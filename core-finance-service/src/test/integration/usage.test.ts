import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { resetIntegrationDatabase, startIntegrationRuntime, stopIntegrationRuntime, WIREMOCK_URL } from './helpers/runtime';
import { authHeader, createInstitution, makeUser, seedSystemCategories } from './helpers/auth';
import { freeFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

async function usageOf(token: string) {
  const res = await app.inject({ method: 'GET', url: '/usage', headers: authHeader(token) });
  expect(res.statusCode).toBe(200);
  return res.json();
}

describe('Jornada: medidor de uso do plano', () => {
  it('usuario novo: tudo zerado', async () => {
    const user = makeUser(app);
    expect(await usageOf(user.token)).toEqual({ transactionsThisMonth: 0, budgetsActive: 0, accountsActive: 0, goalsActive: 0 });
  });

  it('conta so o que e do usuario, ignora arquivados, transferencias e o que e dos outros', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const other = makeUser(app);
    const now = new Date();

    const [a1, a2] = await Promise.all([
      prisma.account.create({ data: { userId: user.userId, name: 'Nubank', type: 'checking' } }),
      prisma.account.create({ data: { userId: user.userId, name: 'Antiga', type: 'checking', archivedAt: now } }),
    ]);
    await prisma.account.create({ data: { userId: other.userId, name: 'Do outro', type: 'checking' } });
    await prisma.goal.createMany({
      data: [
        { userId: user.userId, name: 'Reserva', type: 'savings', targetAmount: 1000 },
        { userId: user.userId, name: 'Feita', type: 'savings', targetAmount: 10, status: 'completed' },
        { userId: user.userId, name: 'Guardada', type: 'savings', targetAmount: 10, status: 'archived' },
        { userId: other.userId, name: 'Do outro', type: 'savings', targetAmount: 10 },
      ],
    });
    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 500, month: now.getMonth() + 1, year: now.getFullYear() },
    });
    const date = new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1));
    const base = { userId: user.userId, amount: 10, type: 'expense' as const, categoryId: cats.parentId, transactionDate: date, billingDate: date, accountId: a1.id };
    await prisma.transaction.createMany({
      data: [
        { ...base, description: 'Um' },
        { ...base, description: 'Dois' },
        { ...base, description: 'Ponta da transferencia', transferGroupId: '11111111-1111-4111-8111-111111111111', excludedFromTotals: true },
        // Historico de banco desconectado mantendo os dados: manual, mas com o id do provedor (IMP-06).
        { ...base, description: 'Do banco desconectado', externalId: 'pluggy-tx-1' },
        { ...base, userId: other.userId, description: 'Do outro', accountId: undefined },
      ],
    });
    expect(a2.archivedAt).not.toBeNull();

    expect(await usageOf(user.token)).toEqual({ transactionsThisMonth: 2, budgetsActive: 1, accountsActive: 1, goalsActive: 1 });
  });

  it('bate com o bloqueio: ao chegar no limite, o uso mostrado e o que a API recusa', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ accounts: 2 }), 'FREE');
    const institutionId = await createInstitution(app, user.token);
    for (const name of ['A', 'B']) {
      const res = await app.inject({ method: 'POST', url: '/accounts', headers: authHeader(user.token), payload: { name, type: 'checking', institutionId } });
      expect(res.statusCode).toBe(201);
    }

    expect((await usageOf(user.token)).accountsActive).toBe(2);
    const blocked = await app.inject({ method: 'POST', url: '/accounts', headers: authHeader(user.token), payload: { name: 'C', type: 'checking', institutionId } });
    expect(blocked.statusCode).toBe(402);
    expect(blocked.json()).toMatchObject({ current: 2, limit: 2 });
  });

  it('exige autenticacao', async () => {
    expect((await app.inject({ method: 'GET', url: '/usage' })).statusCode).toBe(401);
  });
});
