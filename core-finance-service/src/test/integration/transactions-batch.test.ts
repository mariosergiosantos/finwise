import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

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

async function setup() {
  const cats = await seedSystemCategories(prisma);
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  const make = (userId: string, description: string) =>
    prisma.transaction.create({
      data: {
        userId, description, amount: 10, type: 'expense', categoryId: cats.parentId,
        transactionDate: new Date('2026-11-05'), billingDate: new Date('2026-11-05'), status: 'confirmed',
      },
    });
  return { cats, user, make };
}

const batch = (token: string, payload: Record<string, unknown>) =>
  app.inject({ method: 'POST', url: '/transactions/batch', headers: authHeader(token), payload });

describe('Jornada: acoes em lote nas transacoes', () => {
  it('exclui varias de uma vez, ignora o id de outro usuario e nao mexe no que nao foi selecionado', async () => {
    const { user, make } = await setup();
    const other = makeUser(app);
    const [a, b, keep] = await Promise.all([make(user.userId, 'A'), make(user.userId, 'B'), make(user.userId, 'Fica')]);
    const foreign = await make(other.userId, 'Alheia');

    const res = await batch(user.token, { action: 'delete', ids: [a.id, b.id, foreign.id] });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ done: 2, skipped: [{ id: foreign.id, reason: 'notFound' }] });
    expect(await prisma.transaction.count({ where: { id: { in: [a.id, b.id] } } })).toBe(0);
    expect(await prisma.transaction.count({ where: { id: { in: [keep.id, foreign.id] } } })).toBe(2);
  });

  it('as duas pontas de uma transferencia selecionadas contam como feitas; lancamento do banco e ignorado', async () => {
    const { user, make } = await setup();
    const group = 'a0000000-0000-4000-8000-0000000000aa';
    const [out, inn] = await Promise.all(['saida', 'entrada'].map((description, i) =>
      prisma.transaction.create({
        data: {
          userId: user.userId, description, amount: 50, type: i === 0 ? 'expense' : 'income',
          transactionDate: new Date('2026-11-05'), billingDate: new Date('2026-11-05'), status: 'confirmed',
          excludedFromTotals: true, exclusionReason: 'own_transfer', transferGroupId: group,
        },
      })));
    const bank = await prisma.transaction.create({
      data: {
        userId: user.userId, description: 'Do banco', amount: 5, type: 'expense', source: 'open_finance',
        transactionDate: new Date('2026-11-05'), billingDate: new Date('2026-11-05'), status: 'confirmed',
      },
    });
    const plain = await make(user.userId, 'Comum');

    const res = await batch(user.token, { action: 'delete', ids: [out.id, inn.id, bank.id, plain.id] });

    expect(res.json()).toEqual({ done: 3, skipped: [{ id: bank.id, reason: 'readOnly' }] });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('recategoriza varias pela mesma regra da edicao e ignora a ponta de transferencia', async () => {
    const { cats, user, make } = await setup();
    const [a, b] = await Promise.all([make(user.userId, 'Mercado A'), make(user.userId, 'Mercado B')]);
    const leg = await prisma.transaction.create({
      data: {
        userId: user.userId, description: 'Ponta', amount: 5, type: 'expense', categoryId: cats.parentId,
        transactionDate: new Date('2026-11-05'), billingDate: new Date('2026-11-05'), status: 'confirmed',
        excludedFromTotals: true, exclusionReason: 'own_transfer', transferGroupId: 'a0000000-0000-4000-8000-0000000000bb',
      },
    });

    const res = await batch(user.token, { action: 'categorize', ids: [a.id, b.id, leg.id], categoryId: cats.parentId, subCategoryId: cats.subId });

    expect(res.json()).toEqual({ done: 2, skipped: [{ id: leg.id, reason: 'transferLocked' }] });
    const rows = await prisma.transaction.findMany({ where: { id: { in: [a.id, b.id] } } });
    expect(rows.every((row) => row.subCategoryId === cats.subId && row.categorySource === 'user')).toBe(true);
  });

  it('categoria inexistente recusa o lote com 400 e nao apaga a categoria dos lancamentos (TX-03)', async () => {
    const { cats, user, make } = await setup();
    const a = await make(user.userId, 'Mercado A');

    const res = await batch(user.token, {
      action: 'categorize',
      ids: [a.id],
      categoryId: '00000000-0000-4000-8000-000000000001',
      subCategoryId: '00000000-0000-4000-8000-000000000002',
    });

    expect(res.statusCode).toBe(400);
    expect((await prisma.transaction.findUnique({ where: { id: a.id } }))?.categoryId).toBe(cats.parentId);
  });

  it('valida o corpo: lista vazia, mais de 100 ids e categoria sem subcategoria dao 400; sem token, 401', async () => {
    const { cats, user } = await setup();
    const id = 'a0000000-0000-4000-8000-0000000000cc';

    expect((await batch(user.token, { action: 'delete', ids: [] })).statusCode).toBe(400);
    expect((await batch(user.token, { action: 'delete', ids: Array.from({ length: 101 }, () => id) })).statusCode).toBe(400);
    expect((await batch(user.token, { action: 'categorize', ids: [id], categoryId: cats.parentId })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/transactions/batch', payload: { action: 'delete', ids: [id] } })).statusCode).toBe(401);
  });
});
