import bcrypt from 'bcrypt';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient, User } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/containers';

const FOOD_CATEGORY_ID = 'a1000000-0000-4000-8000-000000000001';
const SUPERMARKET_SUBCATEGORY_ID = 'b1000000-0000-4000-8000-000000000002';
const INCOME_CATEGORY_ID = 'a1000000-0000-4000-8000-000000000009';
const SALARY_SUBCATEGORY_ID = 'b1000000-0000-4000-8000-000000000040';

let app: FastifyInstance;
let prisma: PrismaClient;

function uniqueEmail(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

function authHeaders(token: string) {
  return { authorization: `Bearer ${token}` };
}

async function createUser(prefix: string, password = 'password123') {
  const email = uniqueEmail(prefix);
  const user = await prisma.user.create({
    data: {
      email,
      password: await bcrypt.hash(password, 10),
      profile: { create: { displayName: prefix } },
    },
  });

  const proPlan = await prisma.plan.findUnique({ where: { type: 'PRO' } });
  if (proPlan) {
    await prisma.userSubscription.create({
      data: { userId: user.id, planId: proPlan.id, status: 'ACTIVE' },
    });
  }

  const token = await (app as any).jwt.sign({ sub: user.id, email: user.email });
  return { user, token };
}

async function createTransaction(
  user: User,
  overrides: Partial<{
    description: string;
    amount: number;
    type: 'income' | 'expense';
    categoryId: string;
    subCategoryId: string | null;
    transactionDate: string;
    billingDate: string;
    account: string | null;
  }> = {}
) {
  return prisma.transaction.create({
    data: {
      userId: user.id,
      description: overrides.description ?? 'Mercado Integracao',
      amount: overrides.amount ?? 150,
      type: overrides.type ?? 'expense',
      categoryId: overrides.categoryId ?? FOOD_CATEGORY_ID,
      subCategoryId: overrides.subCategoryId ?? SUPERMARKET_SUBCATEGORY_ID,
      transactionDate: new Date(overrides.transactionDate ?? '2026-05-10'),
      billingDate: new Date(overrides.billingDate ?? '2026-05-10'),
      account: overrides.account ?? 'Nubank',
      status: 'confirmed',
    },
  });
}

beforeAll(async () => {
  const runtime = await startIntegrationRuntime();
  app = runtime.app;
  prisma = runtime.prisma;
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

describe('Integration containers: auth and user profile', () => {
  it('runs the auth lifecycle against the real database', async () => {
    const email = uniqueEmail('auth');

    const register = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: 'password123', termsAcceptedAt: new Date().toISOString() },
    });

    expect(register.statusCode).toBe(201);
    const registered = register.json();
    expect(registered.token).toEqual(expect.any(String));
    expect(registered.refreshToken).toEqual(expect.any(String));

    const user = await prisma.user.findUnique({
      where: { email },
      include: { profile: true, refreshTokens: true },
    });
    expect(user?.profile?.displayName).toBe(email.split('@')[0]);
    expect(user?.refreshTokens).toHaveLength(1);

    const me = await app.inject({
      method: 'GET',
      url: '/auth/me',
      headers: authHeaders(registered.token),
    });
    expect(me.statusCode).toBe(200);
    expect(me.json().email).toBe(email);

    const updateMe = await app.inject({
      method: 'PUT',
      url: '/auth/me',
      headers: authHeaders(registered.token),
      payload: { displayName: 'Integration User' },
    });
    expect(updateMe.statusCode).toBe(200);
    expect(updateMe.json().profile.displayName).toBe('Integration User');

    const changePassword = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeaders(registered.token),
      payload: { currentPassword: 'password123', newPassword: 'newpass123' },
    });
    expect(changePassword.statusCode).toBe(204);

    const oldPasswordLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'password123' },
    });
    expect(oldPasswordLogin.statusCode).toBe(400);

    const newPasswordLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email, password: 'newpass123' },
    });
    expect(newPasswordLogin.statusCode).toBe(200);

    const loginBody = newPasswordLogin.json();
    const refresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: loginBody.refreshToken },
    });
    expect(refresh.statusCode).toBe(200);

    const reusedRefresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: loginBody.refreshToken },
    });
    expect(reusedRefresh.statusCode).toBe(401);

    const refreshedBody = refresh.json();
    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: refreshedBody.refreshToken },
    });
    expect(logout.statusCode).toBe(204);

    const afterLogoutRefresh = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: refreshedBody.refreshToken },
    });
    expect(afterLogoutRefresh.statusCode).toBe(401);
  });
});

describe('Integration containers: transactions and ownership', () => {
  it('persists transactions, filters by billingDate, and enforces user scope', async () => {
    const owner = await createUser('tx-owner');
    const other = await createUser('tx-other');

    const create = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeaders(owner.token),
      payload: {
        description: 'Compra supermercado',
        amount: 123.45,
        type: 'expense',
        categoryId: FOOD_CATEGORY_ID,
        subCategoryId: SUPERMARKET_SUBCATEGORY_ID,
        transactionDate: '2026-04-30',
        billingDate: '2026-05-01',
        account: 'Nubank',
      },
    });

    expect(create.statusCode).toBe(201);
    const transaction = create.json();
    expect(transaction.amount).toBe(123.45);

    const ownerList = await app.inject({
      method: 'GET',
      url: '/transactions?month=5&year=2026',
      headers: authHeaders(owner.token),
    });
    expect(ownerList.statusCode).toBe(200);
    expect(ownerList.json().data).toHaveLength(1);

    const aprilList = await app.inject({
      method: 'GET',
      url: '/transactions?month=4&year=2026',
      headers: authHeaders(owner.token),
    });
    expect(aprilList.statusCode).toBe(200);
    expect(aprilList.json().data).toHaveLength(0);

    const summary = await app.inject({
      method: 'GET',
      url: '/transactions/summary?month=5&year=2026',
      headers: authHeaders(owner.token),
    });
    expect(summary.statusCode).toBe(200);
    expect(summary.json().totalExpenses).toBe(123.45);

    const otherList = await app.inject({
      method: 'GET',
      url: '/transactions?month=5&year=2026',
      headers: authHeaders(other.token),
    });
    expect(otherList.statusCode).toBe(200);
    expect(otherList.json().data).toHaveLength(0);

    const forbiddenUpdate = await app.inject({
      method: 'PUT',
      url: `/transactions/${transaction.id}`,
      headers: authHeaders(other.token),
      payload: { description: 'Tentativa outro usuario' },
    });
    expect(forbiddenUpdate.statusCode).toBe(404);

    const update = await app.inject({
      method: 'PUT',
      url: `/transactions/${transaction.id}`,
      headers: authHeaders(owner.token),
      payload: { account: 'Itau', status: 'pending' },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json().account).toBe('Itau');
    expect(update.json().status).toBe('pending');

    const forbiddenDelete = await app.inject({
      method: 'DELETE',
      url: `/transactions/${transaction.id}`,
      headers: authHeaders(other.token),
    });
    expect(forbiddenDelete.statusCode).toBe(404);

    const remove = await app.inject({
      method: 'DELETE',
      url: `/transactions/${transaction.id}`,
      headers: authHeaders(owner.token),
    });
    expect(remove.statusCode).toBe(204);
  });
});

describe('Integration containers: categories, budgets, analytics, AI and Redis', () => {
  it('covers category and budget flows with analytics over real data', async () => {
    const { token } = await createUser('analytics-owner');

    const createCategory = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeaders(token),
      payload: {
        name: 'Pets Integracao',
        ruleType: 'ESSENTIAL',
        transactionType: 'expense',
      },
    });
    expect(createCategory.statusCode).toBe(201);
    const parentCategory = createCategory.json();

    const createSubcategory = await app.inject({
      method: 'POST',
      url: '/categories',
      headers: authHeaders(token),
      payload: {
        name: 'Racao Integracao',
        parentId: parentCategory.id,
        ruleType: 'ESSENTIAL',
        transactionType: 'expense',
      },
    });
    expect(createSubcategory.statusCode).toBe(201);
    const category = createSubcategory.json();

    const deleteSystemCategory = await app.inject({
      method: 'DELETE',
      url: `/categories/${FOOD_CATEGORY_ID}`,
      headers: authHeaders(token),
    });
    expect(deleteSystemCategory.statusCode).toBe(403);

    const upsertBudget = await app.inject({
      method: 'POST',
      url: '/budgets/upsert',
      headers: authHeaders(token),
      payload: {
        categoryId: category.id,
        monthlyLimit: 200,
        month: 5,
        year: 2026,
      },
    });
    expect(upsertBudget.statusCode).toBe(200);
    expect(upsertBudget.json().monthlyLimit).toBe(200);

    const transaction = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeaders(token),
      payload: {
        description: 'Pet shop',
        amount: 80,
        type: 'expense',
        categoryId: category.id,
        subCategoryId: null,
        transactionDate: '2026-05-11',
        billingDate: '2026-05-11',
        account: 'Inter',
      },
    });
    expect(transaction.statusCode).toBe(201);

    const budgetVariance = await app.inject({
      method: 'GET',
      url: '/analytics/budget-variance?month=5&year=2026',
      headers: authHeaders(token),
    });
    expect(budgetVariance.statusCode).toBe(200);
    expect(budgetVariance.json()).toEqual([
      expect.objectContaining({
        category: 'Racao Integracao',
        budgetLimit: 200,
        actualSpent: 80,
        isOverBudget: false,
      }),
    ]);

    const budgetSpending = await app.inject({
      method: 'GET',
      url: '/analytics/budget-spending?month=5&year=2026',
      headers: authHeaders(token),
    });
    expect(budgetSpending.statusCode).toBe(200);
    expect(budgetSpending.json()).toEqual({ 'Racao Integracao': 80 });

    const overview = await app.inject({
      method: 'GET',
      url: '/analytics/overview?month=5&year=2026',
      headers: authHeaders(token),
    });
    expect(overview.statusCode).toBe(200);
    expect(overview.json()).toEqual(
      expect.objectContaining({
        totalSpent: 80,
        budgetAccuracy: [
          expect.objectContaining({
            category: 'Racao Integracao',
            actualSpent: 80,
          }),
        ],
      })
    );
  });

  it('generates AI insights via WireMock and checks Redis through health', async () => {
    const { user, token } = await createUser('ai-owner');
    await createTransaction(user, {
      description: 'Salario mensal',
      amount: 5000,
      type: 'income',
      categoryId: INCOME_CATEGORY_ID,
      subCategoryId: SALARY_SUBCATEGORY_ID,
      transactionDate: '2026-05-05',
      billingDate: '2026-05-05',
      account: 'Empresa',
    });
    await createTransaction(user, {
      description: 'Delivery recorrente',
      amount: 180,
      type: 'expense',
      transactionDate: '2026-05-06',
      billingDate: '2026-05-06',
    });

    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json().redis).toBe('ok');

    const generate = await app.inject({
      method: 'POST',
      url: '/analytics/ai-insights/generate',
      headers: authHeaders(token),
    });
    expect(generate.statusCode).toBe(200);
    expect(generate.json()).toEqual([
      expect.objectContaining({
        title: 'Ajuste delivery',
        type: 'saving',
        savings_amount: 120,
      }),
      expect.objectContaining({
        title: 'Reserva em dia',
        type: 'tip',
      }),
    ]);

    const persisted = await prisma.aiInsight.count({ where: { userId: user.id } });
    expect(persisted).toBe(2);

    const listInsights = await app.inject({
      method: 'GET',
      url: '/analytics/ai-insights',
      headers: authHeaders(token),
    });
    expect(listInsights.statusCode).toBe(200);
    expect(listInsights.json()).toHaveLength(2);
  });
});
