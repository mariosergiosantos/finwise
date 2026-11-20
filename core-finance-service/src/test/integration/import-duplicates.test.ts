import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser } from './helpers/auth';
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

async function seed(userId: string, token: string) {
  await stubBillingFeatures(WIREMOCK_URL, userId, proFeatures());
  const institutionId = await createInstitution(app, token);
  const account = await prisma.account.create({ data: { userId, name: 'Nubank', type: 'checking', institutionId } });
  await prisma.transaction.create({
    data: {
      userId,
      accountId: account.id,
      type: 'expense',
      amount: 12.5,
      description: 'Padaria Central',
      transactionDate: new Date('2026-11-03'),
      billingDate: new Date('2026-11-03'),
    },
  });
  return account;
}

const item = (description: string, amount: number, transactionDate: string, type: 'income' | 'expense' = 'expense') => ({
  description,
  amount,
  type,
  transactionDate,
});

describe('Jornada: duplicatas na importacao', () => {
  it('marca as linhas que ja existem na conta (ignorando caixa e acento) e deixa as novas', async () => {
    const user = makeUser(app);
    const account = await seed(user.userId, user.token);

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/duplicates',
      headers: authHeader(user.token),
      payload: {
        accountId: account.id,
        items: [item('PADARIA CENTRAL', 12.5, '2026-11-03'), item('Padaria Central', 12.5, '2026-11-04'), item('Mercado', 99, '2026-11-03')],
      },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ duplicates: [true, false, false] });
  });

  it('nao compara com transacoes de outra conta do mesmo usuario', async () => {
    const user = makeUser(app);
    await seed(user.userId, user.token);
    const institutionId = await createInstitution(app, user.token, 'Outro Banco');
    const other = await prisma.account.create({ data: { userId: user.userId, name: 'Outra', type: 'checking', institutionId } });

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/duplicates',
      headers: authHeader(user.token),
      payload: { accountId: other.id, items: [item('Padaria Central', 12.5, '2026-11-03')] },
    });

    expect(res.json()).toEqual({ duplicates: [false] });
  });

  it('recusa a conta de outro usuario e nao revela o que ele tem', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const account = await seed(owner.userId, owner.token);

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/duplicates',
      headers: authHeader(intruder.token),
      payload: { accountId: account.id, items: [item('Padaria Central', 12.5, '2026-11-03')] },
    });

    expect(res.statusCode).toBe(400);
  });

  it('exige autenticacao e valida o corpo', async () => {
    const user = makeUser(app);

    const anonymous = await app.inject({ method: 'POST', url: '/transactions/duplicates', payload: { items: [] } });
    expect(anonymous.statusCode).toBe(401);

    const invalid = await app.inject({
      method: 'POST',
      url: '/transactions/duplicates',
      headers: authHeader(user.token),
      payload: { items: [{ description: 'x', amount: 1, type: 'expense', transactionDate: '03/11/2026' }] },
    });
    expect(invalid.statusCode).toBe(400);
  });
});
