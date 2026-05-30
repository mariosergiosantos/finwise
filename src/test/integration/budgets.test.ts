import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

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
});
