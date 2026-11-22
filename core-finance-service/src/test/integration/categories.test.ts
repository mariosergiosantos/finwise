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

describe('Jornada: arvore de categorias', () => {
  it('lista categorias de sistema + customizadas do usuario em arvore', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await prisma.category.create({
      data: { name: 'Minha Custom', userId: user.userId, isSystem: false },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/categories',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    const tree = res.json();
    const names = tree.map((c: { name: string }) => c.name);
    expect(names).toEqual(expect.arrayContaining(['Alimentacao', 'Outros', 'Minha Custom']));
    const alimentacao = tree.find((c: { name: string }) => c.name === 'Alimentacao');
    expect(alimentacao.children.map((c: { id: string }) => c.id)).toContain(cats.subId);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'GET', url: '/categories' });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: CRUD de categoria customizada', () => {
  it('cria, atualiza e exclui categoria do usuario', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);

    const created = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeader(user.token),
      payload: { name: 'Pets', transactionType: 'expense', icon: '🐶', color: '#abc' },
    });
    expect(created.statusCode).toBe(201);
    const id = created.json().id;
    expect(created.json()).toMatchObject({ name: 'Pets', isSystem: false });

    const updated = await app.inject({
      method: 'PUT',
      url: `/categories/${id}`,
      headers: authHeader(user.token),
      payload: { name: 'Pets & Cia' },
    });
    expect(updated.statusCode).toBe(200);
    expect(updated.json().name).toBe('Pets & Cia');

    const deleted = await app.inject({
      method: 'DELETE',
      url: `/categories/${id}`,
      headers: authHeader(user.token),
    });
    expect(deleted.statusCode).toBe(204);
    expect(await prisma.category.count({ where: { id } })).toBe(0);
  });

  it('rejeita criacao com parentId de categoria privada de outro usuario (IDOR)', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const privateCategory = await prisma.category.create({
      data: { name: 'Categoria Privada do Dono', userId: owner.userId, isSystem: false },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeader(intruder.token),
      payload: { name: 'Filha invasora', parentId: privateCategory.id },
    });
    expect(res.statusCode).toBe(400);
    expect(await prisma.category.count({ where: { userId: intruder.userId } })).toBe(0);
  });

  it('aceita criacao com parentId de categoria de sistema ou propria do usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const ownParent = await prisma.category.create({
      data: { name: 'Meu Pai', userId: user.userId, isSystem: false },
    });

    const withSystemParent = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeader(user.token),
      payload: { name: 'Filha de sistema', parentId: cats.parentId },
    });
    expect(withSystemParent.statusCode).toBe(201);

    const withOwnParent = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeader(user.token),
      payload: { name: 'Filha propria', parentId: ownParent.id },
    });
    expect(withOwnParent.statusCode).toBe(201);
  });

  it('rejeita exclusao de categoria de sistema (403)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);

    const res = await app.inject({
      method: 'DELETE',
      url: `/categories/${cats.parentId}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(403);
  });

  it('rejeita exclusao de categoria em uso por transacoes (409)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    const custom = await prisma.category.create({
      data: { name: 'EmUso', userId: user.userId, isSystem: false },
    });
    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'x',
        amount: 5,
        type: 'expense',
        categoryId: custom.id,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/categories/${custom.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(409);
  });

  it('exclui categoria propria que ja teve orcamento (apaga as versoes do orcamento) (TX-04)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const custom = await prisma.category.create({
      data: { name: 'ComOrcamento', userId: user.userId, isSystem: false },
    });
    const budget = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeader(user.token),
      payload: { categoryId: custom.id, monthlyLimit: 300, month: 5, year: 2026 },
    });
    expect(budget.statusCode).toBe(200);

    const res = await app.inject({
      method: 'DELETE',
      url: `/categories/${custom.id}`,
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(204);
    expect(await prisma.budget.count({ where: { categoryId: custom.id } })).toBe(0);
    expect(await prisma.category.count({ where: { id: custom.id } })).toBe(0);
  });

  it('categoria com subcategorias devolve 409 em vez de 500 (TX-04)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    const parent = await prisma.category.create({ data: { name: 'Pai', userId: user.userId, isSystem: false } });
    await prisma.category.create({ data: { name: 'Filha', parentId: parent.id, userId: user.userId, isSystem: false } });

    const res = await app.inject({
      method: 'DELETE',
      url: `/categories/${parent.id}`,
      headers: authHeader(user.token),
    });

    expect(res.statusCode).toBe(409);
  });
});

describe('Jornada: visibilidade de categorias de sistema', () => {
  it('oculta categoria de sistema e reflete em GET /categories/visibility', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);

    const set = await app.inject({
      method: 'PATCH',
      url: `/categories/system/${cats.parentId}/visibility`,
      headers: authHeader(user.token),
      payload: { hidden: true },
    });
    expect(set.statusCode).toBe(204);

    const list = await app.inject({
      method: 'GET',
      url: '/categories/visibility',
      headers: authHeader(user.token),
    });
    expect(list.statusCode).toBe(200);
    expect(list.json()).toEqual(
      expect.arrayContaining([{ categoryId: cats.parentId, hidden: true }]),
    );

    const row = await prisma.userCategoryVisibility.findFirst({
      where: { userId: user.userId, categoryId: cats.parentId },
    });
    expect(row?.hidden).toBe(true);
  });

  it('retorna 404 ao tentar ocultar categoria de sistema inexistente', async () => {
    const user = makeUser(app);
    const res = await app.inject({
      method: 'PATCH',
      url: '/categories/system/00000000-0000-0000-0000-000000000000/visibility',
      headers: authHeader(user.token),
      payload: { hidden: true },
    });
    expect(res.statusCode).toBe(404);
  });
});
