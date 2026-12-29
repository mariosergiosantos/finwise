import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser, seedSystemCategories } from './helpers/auth';
import {
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAuthNotificationPreferences,
  stubAuthUserById,
  stubBillingFeatures,
} from './helpers/wiremock';
import { findNotificationRequests } from './helpers/notification-stream';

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

describe('Jornada: orcamentos (list/upsert/delete + limit gate)', () => {
  it('cria orcamento via upsert e lista', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const created = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, monthlyLimit: 800, month: 5, year: 2026 },
    });
    expect(created.statusCode).toBe(200);
    expect(created.json()).toMatchObject({ monthlyLimit: 800, month: 5, year: 2026 });

    const list = await app.inject({
      method: 'GET',
      url: '/budgets',
      headers: authHeader(user.token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0].monthlyLimit).toBe(800);
  });

  it('upsert atualiza o limite de um orcamento existente (mesma chave)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, monthlyLimit: 500, month: 5, year: 2026 },
    });
    const updated = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, monthlyLimit: 900, month: 5, year: 2026 },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().monthlyLimit).toBe(900);
    expect(await prisma.budget.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('bloqueia novo orcamento com 402 ao atingir o limite de budgets_active', async () => {
    const cats = await seedSystemCategories(prisma);
    const sub2 = await prisma.category.create({
      data: { name: 'Transporte', isSystem: true, transactionType: 'expense' },
    });
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ budgets: 1 }), 'FREE');

    const first = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, monthlyLimit: 500, month: 5, year: 2026 },
    });
    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: sub2.id, monthlyLimit: 200, month: 5, year: 2026 },
    });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({ featureKey: 'budgets_active', limit: 1 });
    expect(await prisma.budget.count({ where: { userId: user.userId } })).toBe(1);
  });

  it('exclui orcamento (204) e retorna 404 para inexistente', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    // Do mes atual e sem versao anterior: nao ha historico a preservar, a linha some.
    const now = new Date();
    const created = await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 300, month: now.getMonth() + 1, year: now.getFullYear() },
    });

    const del = await app.inject({
      method: 'DELETE',
      url: `/budgets/${created.id}`,
      headers: authHeader(user.token),
    });
    expect(del.statusCode).toBe(204);
    expect(await prisma.budget.count({ where: { id: created.id } })).toBe(0);

    const missing = await app.inject({
      method: 'DELETE',
      url: `/budgets/${created.id}`,
      headers: authHeader(user.token),
    });
    expect(missing.statusCode).toBe(404);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/budgets' });
    expect(res.statusCode).toBe(401);
  });

  it('rejeita upsert com categoria privada de outro usuario (IDOR)', async () => {
    await seedSystemCategories(prisma);
    const owner = makeUser(app);
    const intruder = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, intruder.userId, proFeatures());
    const privateCategory = await prisma.category.create({
      data: { name: 'Categoria Privada do Dono', userId: owner.userId, isSystem: false },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(intruder.token),
      payload: { categoryId: privateCategory.id, monthlyLimit: 500, month: 5, year: 2026 },
    });
    expect(res.statusCode).toBe(400);
    expect(await prisma.budget.count({ where: { userId: intruder.userId } })).toBe(0);
  });

  it('aceita upsert com categoria de sistema ou propria do usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const ownCategory = await prisma.category.create({
      data: { name: 'Minha Categoria', userId: user.userId, isSystem: false },
    });

    const systemRes = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, monthlyLimit: 500, month: 5, year: 2026 },
    });
    expect(systemRes.statusCode).toBe(200);

    const ownRes = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: ownCategory.id, monthlyLimit: 300, month: 6, year: 2026 },
    });
    expect(ownRes.statusCode).toBe(200);
  });
});

describe('Jornada: alerta de orcamento estourado por e-mail', () => {
  function txPayload(categoryId: string, subCategoryId: string, overrides: Record<string, unknown> = {}) {
    return {
      description: 'Gasto',
      amount: 60,
      type: 'expense',
      categoryId,
      subCategoryId,
      transactionDate: '2026-05-10',
      billingDate: '2026-05-10',
      status: 'confirmed',
      ...overrides,
    };
  }

  async function countBudgetExceededCalls(email: string) {
    const calls = await findNotificationRequests();
    return calls.filter(
      (c) => c.recipient === email && c.templateKey === 'budget-exceeded',
    );
  }

  it('notifica na transacao que estoura o orcamento e nao repete na seguinte (create)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 100, month: 5, year: 2026 },
    });

    const first = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    expect(first.statusCode).toBe(201);
    expect(await countBudgetExceededCalls(email)).toHaveLength(0);

    const second = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    expect(second.statusCode).toBe(201);
    expect(await countBudgetExceededCalls(email)).toHaveLength(1);

    const third = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    expect(third.statusCode).toBe(201);
    expect(await countBudgetExceededCalls(email)).toHaveLength(1);
  });

  it('notifica quando uma edicao (update) faz o gasto ultrapassar o limite', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 100, month: 5, year: 2026 },
    });

    const created = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    const transactionId = created.json().id;
    expect(await countBudgetExceededCalls(email)).toHaveLength(0);

    const updated = await app.inject({
      method: 'PUT',
      url: `/transactions/${transactionId}`,
      headers: authHeader(user.token),
      payload: { amount: 150 },
    });
    expect(updated.statusCode).toBe(200);
    expect(await countBudgetExceededCalls(email)).toHaveLength(1);
  });

  it('notifica apenas uma vez quando um lote (bulk) estoura o orcamento', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 100, month: 5, year: 2026 },
    });

    const bulk = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: {
        transactions: [
          txPayload(cats.parentId, cats.subId, { amount: 70 }),
          txPayload(cats.parentId, cats.subId, { amount: 70 }),
        ],
      },
    });
    expect(bulk.statusCode).toBe(201);
    expect(await countBudgetExceededCalls(email)).toHaveLength(1);
  });

  it('notifica tambem por SMS quando o usuario tem o canal habilitado com telefone', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    const phoneNumber = '+5511999999999';
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await stubAuthNotificationPreferences(WIREMOCK_URL, user.userId, {
      phoneNumber,
      emailEnabled: true,
      smsEnabled: true,
      whatsappEnabled: false,
      pushEnabled: false,
    });

    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 100, month: 5, year: 2026 },
    });

    const first = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, cats.subId, { amount: 60 }),
    });
    expect(second.statusCode).toBe(201);

    const calls = await findNotificationRequests();
    const smsCalls = calls.filter(
      (c) => c.channel === 'SMS' && c.recipient === phoneNumber,
    );
    expect(smsCalls).toHaveLength(1);
    expect(smsCalls[0].idempotencyKey).toMatch(/^budget-exceeded:.*:SMS$/);

    const emailCalls = calls.filter(
      (c) => c.channel === 'EMAIL' && c.recipient === email,
    );
    expect(emailCalls).toHaveLength(1);
  });
});

describe('Jornada: orcamento vale ate mudar (versoes por mes)', () => {
  async function upsert(token: string, categoryId: string, monthlyLimit: number, month: number, year: number) {
    return app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(token),
      payload: { categoryId, monthlyLimit, month, year },
    });
  }

  async function list(token: string, query = '') {
    const res = await app.inject({ method: 'GET', url: `/budgets${query}`, headers: authHeader(token) });
    expect(res.statusCode).toBe(200);
    return res.json() as Array<{ id: string; categoryId: string; monthlyLimit: number; month: number; year: number }>;
  }

  it('um orcamento criado em setembro continua valendo em novembro, na lista e na analise', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await upsert(user.token, cats.parentId, 500, 9, 2026);

    const november = await list(user.token, '?month=11&year=2026');
    expect(november).toHaveLength(1);
    expect(november[0]).toMatchObject({ monthlyLimit: 500, month: 9 });

    const variance = await app.inject({
      method: 'GET',
      url: '/analytics/budget-variance?month=11&year=2026',
      headers: authHeader(user.token),
    });
    expect(variance.statusCode).toBe(200);
    expect(variance.json()).toEqual([expect.objectContaining({ category: 'Alimentacao', budgetLimit: 500 })]);

    // Antes de setembro o orcamento ainda nao existia.
    expect(await list(user.token, '?month=8&year=2026')).toHaveLength(0);
  });

  it('editar o limite em outro mes cria uma versao nova: sem card duplicado e com o passado preservado', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await upsert(user.token, cats.parentId, 500, 9, 2026);
    await upsert(user.token, cats.parentId, 700, 11, 2026);

    expect(await prisma.budget.count({ where: { userId: user.userId } })).toBe(2);

    const november = await list(user.token, '?month=11&year=2026');
    expect(november).toHaveLength(1);
    expect(november[0].monthlyLimit).toBe(700);

    const october = await list(user.token, '?month=10&year=2026');
    expect(october).toHaveLength(1);
    expect(october[0].monthlyLimit).toBe(500);
  });

  it('o limite do plano conta categorias com orcamento, nao linhas de meses', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ budgets: 1 }));

    expect((await upsert(user.token, cats.parentId, 500, 9, 2026)).statusCode).toBe(200);
    // Mesma categoria, mes novo: nao consome o limite (antes batia 402 "Erro ao atualizar").
    expect((await upsert(user.token, cats.parentId, 650, 10, 2026)).statusCode).toBe(200);
    expect((await upsert(user.token, cats.parentId, 700, 11, 2026)).statusCode).toBe(200);
    // Categoria nova: ai sim passa do limite de 1.
    const blocked = await upsert(user.token, cats.outrosId, 100, 11, 2026);
    expect(blocked.statusCode).toBe(402);
    expect(blocked.json()).toMatchObject({ current: 1, limit: 1 });
  });

  it('excluir o orcamento vigente encerra a partir do mes atual e preserva o historico', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const now = new Date();
    const month = now.getMonth() + 1;
    const year = now.getFullYear();
    const previous = month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 500, ...previous },
    });

    const current = await list(user.token);
    expect(current).toHaveLength(1);

    const del = await app.inject({ method: 'DELETE', url: `/budgets/${current[0].id}`, headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);

    expect(await list(user.token)).toHaveLength(0);
    const past = await list(user.token, `?month=${previous.month}&year=${previous.year}`);
    expect(past).toHaveLength(1);
    expect(past[0].monthlyLimit).toBe(500);

    // A versao antiga ja nao e a vigente: repetir o pedido nao parece sucesso.
    const again = await app.inject({ method: 'DELETE', url: `/budgets/${current[0].id}`, headers: authHeader(user.token) });
    expect(again.statusCode).toBe(404);

    // Recriar reativa o orcamento.
    expect((await upsert(user.token, cats.parentId, 800, month, year)).statusCode).toBe(200);
    const recreated = await list(user.token);
    expect(recreated).toHaveLength(1);
    expect(recreated[0].monthlyLimit).toBe(800);
  });

  it('o alerta de estouro funciona em um mes posterior ao da criacao do orcamento', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    await upsert(user.token, cats.parentId, 100, 9, 2026);

    const spend = (amount: number) =>
      app.inject({
        method: 'POST',
        url: '/transactions',
        headers: authHeader(user.token),
        payload: {
          description: 'Gasto',
          amount,
          type: 'expense',
          categoryId: cats.parentId,
          subCategoryId: cats.subId,
          transactionDate: '2026-11-10',
          billingDate: '2026-11-10',
          status: 'confirmed',
        },
      });

    expect((await spend(60)).statusCode).toBe(201);
    expect((await spend(60)).statusCode).toBe(201);

    const calls = (await findNotificationRequests()).filter(
      (c) => c.recipient === email && c.templateKey === 'budget-exceeded',
    );
    expect(calls).toHaveLength(1);
    expect(calls[0].idempotencyKey).toContain('2026-11');
  });
});

describe('Jornada: orcamento pelo mes da fatura do cartao', () => {
  it('a compra de 29/11 consome o orcamento de janeiro, nao o de dezembro, e o alerta sai com o mes 1', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const email = `user-${user.userId.slice(0, 8)}@integration.test`;
    const headers = authHeader(user.token);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthUserById(WIREMOCK_URL, {
      id: user.userId,
      email,
      deletedAt: null,
      purgeScheduledAt: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const post = async (url: string, payload: Record<string, unknown>) => {
      const res = await app.inject({ method: 'POST', url, headers, payload });
      expect([200, 201]).toContain(res.statusCode);
      return res.json();
    };
    const institutionId = await createInstitution(app, user.token);
    const card = await post('/accounts', { institutionId, name: 'Roxinho', type: 'credit_card', creditLimit: 5000, closingDay: 25, dueDay: 5 });
    for (const [month, year] of [[12, 2026], [1, 2027]]) await post('/budgets/upsert', { categoryId: cats.parentId, monthlyLimit: 100, month, year });

    await post('/transactions', {
      description: 'Fone de ouvido', amount: 300, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId,
      accountId: card.id, transactionDate: '2026-11-29', status: 'confirmed',
    });

    const alerts = (await findNotificationRequests()).filter((call) => call.recipient === email && call.templateKey === 'budget-exceeded');
    expect(alerts).toHaveLength(1);
    expect(alerts[0].templateData).toMatchObject({ month: 1, year: 2027 });

    const get = async (url: string) => (await app.inject({ method: 'GET', url, headers })).json();
    expect(await get('/analytics/budget-spending?month=12&year=2026')).toEqual({});
    expect(Object.values(await get('/analytics/budget-spending?month=1&year=2027'))).toEqual([300]);
    const variance = async (month: number, year: number) => (await get(`/analytics/budget-variance?month=${month}&year=${year}`))[0];
    expect(await variance(12, 2026)).toMatchObject({ actualSpent: 0, isOverBudget: false });
    expect(await variance(1, 2027)).toMatchObject({ actualSpent: 300, isOverBudget: true });
    expect((await get('/analytics/overview?month=1&year=2027')).totalSpent).toBe(300);
    const series = await get('/analytics/summary?month=1&year=2027');
    expect(series.slice(-2).map((item: { expenses: number }) => item.expenses)).toEqual([0, 300]);
  });
});
