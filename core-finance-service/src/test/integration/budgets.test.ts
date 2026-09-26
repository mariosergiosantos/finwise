import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import {
  findWiremockRequests,
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAuthNotificationPreferences,
  stubAuthUserById,
  stubBillingFeatures,
  stubNotificationServiceAccept,
} from './helpers/wiremock';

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

    const created = await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 300, month: 5, year: 2026 },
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
    const calls = await findWiremockRequests(process.env.NOTIFICATION_SERVICE_URL!, '/internal/notifications');
    return calls.filter(
      (c) => c.request.bodyAsJson?.recipient === email && c.request.bodyAsJson?.templateKey === 'budget-exceeded',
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
    await stubNotificationServiceAccept(WIREMOCK_URL);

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
    await stubNotificationServiceAccept(WIREMOCK_URL);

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
    await stubNotificationServiceAccept(WIREMOCK_URL);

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
    await stubNotificationServiceAccept(WIREMOCK_URL);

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

    const calls = await findWiremockRequests(process.env.NOTIFICATION_SERVICE_URL!, '/internal/notifications');
    const smsCalls = calls.filter(
      (c) => c.request.bodyAsJson?.channel === 'SMS' && c.request.bodyAsJson?.recipient === phoneNumber,
    );
    expect(smsCalls).toHaveLength(1);
    expect(smsCalls[0].request.bodyAsJson?.idempotencyKey).toMatch(/^budget-exceeded:.*:SMS$/);

    const emailCalls = calls.filter(
      (c) => c.request.bodyAsJson?.channel === 'EMAIL' && c.request.bodyAsJson?.recipient === email,
    );
    expect(emailCalls).toHaveLength(1);
  });
});
