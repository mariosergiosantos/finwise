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

const MENSAGEM = 'Esta conta é sincronizada com o banco: os lançamentos vêm do banco. Para lançar à mão, use uma conta manual.';

async function setup() {
  const cats = await seedSystemCategories(prisma);
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  const connected = await prisma.account.create({
    data: { userId: user.userId, name: 'Banco conectado', type: 'checking', source: 'open_finance', externalId: 'ext-tx06' },
  });
  const manual = await prisma.account.create({
    data: { userId: user.userId, name: 'Conta manual', type: 'checking' },
  });
  return { cats, user, connected, manual };
}

const count = (userId: string) => prisma.transaction.count({ where: { userId } });

function txPayload(categoryId: string, overrides: Record<string, unknown> = {}) {
  return {
    description: 'Almoco',
    amount: 42.5,
    type: 'expense',
    categoryId,
    transactionDate: '2026-05-10',
    status: 'confirmed',
    ...overrides,
  };
}

describe('Jornada: conta conectada ao banco nao aceita lancamento manual (TX-06)', () => {
  it('POST /transactions devolve 409 com a mensagem e nao grava', async () => {
    const { cats, user, connected } = await setup();

    const res = await app.inject({
      method: 'POST', url: '/transactions', headers: authHeader(user.token),
      payload: txPayload(cats.parentId, { accountId: connected.id }),
    });

    expect(res.statusCode).toBe(409);
    expect(res.json().message).toBe(MENSAGEM);
    expect(await count(user.userId)).toBe(0);
  });

  it('POST /transactions segue funcionando em conta manual e sem conta', async () => {
    const { cats, user, manual } = await setup();

    const withAccount = await app.inject({
      method: 'POST', url: '/transactions', headers: authHeader(user.token),
      payload: txPayload(cats.parentId, { accountId: manual.id }),
    });
    const withoutAccount = await app.inject({
      method: 'POST', url: '/transactions', headers: authHeader(user.token),
      payload: txPayload(cats.parentId),
    });

    expect(withAccount.statusCode).toBe(201);
    expect(withoutAccount.statusCode).toBe(201);
  });

  it('POST /transactions/bulk devolve 409 e nao grava nenhuma linha do lote', async () => {
    const { cats, user, connected, manual } = await setup();
    const row = (accountId: string) => ({
      description: 'Importada', amount: 20, type: 'expense', categoryId: cats.parentId,
      subCategoryId: cats.subId, transactionDate: '2026-05-10', accountId,
    });

    const res = await app.inject({
      method: 'POST', url: '/transactions/bulk', headers: authHeader(user.token),
      payload: { transactions: [row(manual.id), row(connected.id)] },
    });

    expect(res.statusCode).toBe(409);
    expect(await count(user.userId)).toBe(0);
  });

  it('PUT trocando para conta conectada devolve 409; manter a conta ou editar lancamento do banco continua permitido', async () => {
    const { cats, user, connected, manual } = await setup();
    const day = new Date('2026-05-10');
    const own = await prisma.transaction.create({
      data: { userId: user.userId, description: 'Minha', amount: 10, type: 'expense', accountId: manual.id, transactionDate: day, billingDate: day },
    });
    const legacy = await prisma.transaction.create({
      data: { userId: user.userId, description: 'Antiga', amount: 10, type: 'expense', accountId: connected.id, transactionDate: day, billingDate: day },
    });
    const fromBank = await prisma.transaction.create({
      data: {
        userId: user.userId, description: 'Do banco', amount: 10, type: 'expense', accountId: connected.id,
        source: 'open_finance', externalId: 'tx-ext-1', transactionDate: day, billingDate: day,
      },
    });
    const put = (id: string, payload: Record<string, unknown>) =>
      app.inject({ method: 'PUT', url: `/transactions/${id}`, headers: authHeader(user.token), payload });

    const toConnected = await put(own.id, { accountId: connected.id });
    expect(toConnected.statusCode).toBe(409);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: own.id } })).accountId).toBe(manual.id);

    const sameAccount = await put(legacy.id, { accountId: connected.id, description: 'Antiga editada' });
    expect(sameAccount.statusCode).toBe(200);

    const categorize = await put(fromBank.id, { categoryId: cats.parentId, subCategoryId: cats.subId });
    expect(categorize.statusCode).toBe(200);
  });

  it('POST /transactions/recurring devolve 409 e nao cria regra nem lancamentos', async () => {
    const { cats, user, connected } = await setup();

    const res = await app.inject({
      method: 'POST', url: '/transactions/recurring', headers: authHeader(user.token),
      payload: {
        description: 'Aluguel', amount: 1500, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId,
        accountId: connected.id, startDate: '2026-11-10',
      },
    });

    expect(res.statusCode).toBe(409);
    expect(await prisma.recurringTransaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await count(user.userId)).toBe(0);
  });
});
