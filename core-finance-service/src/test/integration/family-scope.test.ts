import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { proFeatures, resetWiremock, stubBillingFamily, stubBillingFeatures } from './helpers/wiremock';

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

/**
 * Cenario: dona e parceiro no mesmo grupo familiar. O parceiro tem uma conta
 * compartilhada (Casa) e uma privada (Pessoal); a dona tem uma conta privada.
 */
async function seedFamily() {
  const owner = makeUser(app);
  const partner = makeUser(app);
  const stranger = makeUser(app);
  const cats = await seedSystemCategories(prisma);
  const now = new Date();

  for (const user of [owner, partner, stranger]) {
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures(), 'FAMILY');
  }
  await stubBillingFamily(WIREMOCK_URL, [owner.userId, partner.userId]);
  await stubBillingFamily(WIREMOCK_URL, [stranger.userId]);

  const ownerAccount = await prisma.account.create({
    data: { userId: owner.userId, name: 'Conta da dona', initialBalance: 1000 },
  });
  const sharedAccount = await prisma.account.create({
    data: { userId: partner.userId, name: 'Casa', initialBalance: 500, sharedWithFamily: true },
  });
  const privateAccount = await prisma.account.create({
    data: { userId: partner.userId, name: 'Pessoal', initialBalance: 9000 },
  });

  const tx = (userId: string, accountId: string | null, description: string, amount: number) => ({
    userId,
    accountId,
    description,
    amount,
    type: 'expense' as const,
    status: 'confirmed' as const,
    categoryId: cats.parentId,
    subCategoryId: cats.subId,
    transactionDate: now,
    billingDate: now,
  });

  await prisma.transaction.createMany({
    data: [
      tx(owner.userId, ownerAccount.id, 'Mercado da dona', 100),
      tx(partner.userId, sharedAccount.id, 'Luz da casa', 200),
      tx(partner.userId, privateAccount.id, 'Presente surpresa', 300),
      tx(partner.userId, null, 'Sem conta', 400),
    ],
  });

  const partnerTransaction = await prisma.transaction.findFirstOrThrow({
    where: { userId: partner.userId, description: 'Luz da casa' },
  });

  await prisma.budget.createMany({
    data: [
      { userId: owner.userId, categoryId: cats.parentId, monthlyLimit: 300, month: now.getMonth() + 1, year: now.getFullYear() },
      { userId: partner.userId, categoryId: cats.parentId, monthlyLimit: 200, month: now.getMonth() + 1, year: now.getFullYear(), sharedWithFamily: true },
    ],
  });

  await prisma.goal.createMany({
    data: [
      { userId: partner.userId, name: 'Viagem em familia', targetAmount: 5000, sharedWithFamily: true },
      { userId: partner.userId, name: 'Meta secreta', targetAmount: 100 },
    ],
  });

  return { owner, partner, stranger, partnerTransaction };
}

function descriptions(body: { data: Array<{ description: string }> }): string[] {
  return body.data.map((transaction) => transaction.description).sort();
}

describe('Jornada: visão familiar de dados (somente leitura)', () => {
  it('self mantem o comportamento individual; family soma apenas contas compartilhadas dos outros', async () => {
    const { owner } = await seedFamily();

    const self = await app.inject({ method: 'GET', url: '/transactions', headers: authHeader(owner.token) });
    expect(descriptions(self.json())).toEqual(['Mercado da dona']);

    const family = await app.inject({
      method: 'GET',
      url: '/transactions?scope=family',
      headers: authHeader(owner.token),
    });
    expect(family.statusCode).toBe(200);
    expect(descriptions(family.json())).toEqual(['Luz da casa', 'Mercado da dona']);
  });

  it('visão de um membro mostra só o que ele compartilhou; estranhos recebem 403', async () => {
    const { owner, partner, stranger } = await seedFamily();

    const memberView = await app.inject({
      method: 'GET',
      url: `/transactions?scope=${partner.userId}`,
      headers: authHeader(owner.token),
    });
    expect(descriptions(memberView.json())).toEqual(['Luz da casa']);

    const forbidden = await app.inject({
      method: 'GET',
      url: `/transactions?scope=${owner.userId}`,
      headers: authHeader(stranger.token),
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('o filtro pelo mês da fatura não vaza transação não compartilhada nem de estranhos', async () => {
    const { owner, partner, stranger } = await seedFamily();
    const shared = await prisma.account.findFirstOrThrow({ where: { userId: partner.userId, name: 'Casa' } });
    const hidden = await prisma.account.findFirstOrThrow({ where: { userId: partner.userId, name: 'Pessoal' } });
    const purchase = (userId: string, accountId: string | null, description: string) => ({
      userId,
      accountId,
      description,
      amount: 50,
      type: 'expense' as const,
      status: 'confirmed' as const,
      transactionDate: new Date('2025-11-29'),
      billingDate: new Date('2026-01-05'),
      billingMonth: new Date('2025-12-01'),
    });
    await prisma.transaction.createMany({
      data: [
        purchase(partner.userId, shared.id, 'Fatura compartilhada'),
        purchase(partner.userId, hidden.id, 'Fatura privada'),
        purchase(stranger.userId, null, 'Fatura de estranho'),
      ],
    });
    const list = async (query: string) =>
      descriptions((await app.inject({ method: 'GET', url: `/transactions?${query}`, headers: authHeader(owner.token) })).json());

    expect(await list('scope=family&month=12&year=2025')).toEqual(['Fatura compartilhada']);
    expect(await list('scope=family&month=11&year=2025')).toEqual([]);
    expect(await list('month=12&year=2025')).toEqual([]);

    const stats = await app.inject({ method: 'GET', url: '/transactions/stats?scope=family&month=12&year=2025', headers: authHeader(owner.token) });
    expect(stats.json().expenses_cents).toBe(5000);
  });

  it('contas, orçamentos, metas e análises respeitam o escopo familiar', async () => {
    const { owner } = await seedFamily();
    const headers = authHeader(owner.token);

    const accounts = await app.inject({ method: 'GET', url: '/accounts/summary?scope=family', headers });
    expect(accounts.json().accounts.map((account: { name: string }) => account.name).sort()).toEqual(['Casa', 'Conta da dona']);
    expect(accounts.json().totalBalance).toBe(1000 - 100 + 500 - 200);

    const budgets = await app.inject({ method: 'GET', url: '/budgets?scope=family', headers });
    expect(budgets.json()).toHaveLength(2);

    const variance = await app.inject({ method: 'GET', url: '/analytics/budget-variance?scope=family', headers });
    expect(variance.json()).toEqual([
      expect.objectContaining({ budgetLimit: 500, actualSpent: 300 }),
    ]);

    const goals = await app.inject({ method: 'GET', url: '/goals?scope=family', headers });
    expect(goals.json().map((goal: { name: string }) => goal.name)).toEqual(['Viagem em familia']);

    const overview = await app.inject({ method: 'GET', url: '/analytics/overview?scope=family', headers });
    expect(overview.json().totalSpent).toBe(300);
  });

  it('dados de outro membro sao somente leitura', async () => {
    const { owner, partnerTransaction } = await seedFamily();

    const update = await app.inject({
      method: 'PUT',
      url: `/transactions/${partnerTransaction.id}`,
      headers: authHeader(owner.token),
      payload: { description: 'Alterada pela dona' },
    });
    expect(update.statusCode).toBe(404);

    const unchanged = await prisma.transaction.findUniqueOrThrow({ where: { id: partnerTransaction.id } });
    expect(unchanged.description).toBe('Luz da casa');
  });

  it('nao permite lancar transacao nem vincular meta na conta compartilhada de outro membro', async () => {
    const { owner } = await seedFamily();
    const cats = await prisma.category.findFirstOrThrow({ where: { name: 'Alimentacao' } });
    const sub = await prisma.category.findFirstOrThrow({ where: { name: 'Restaurantes' } });
    const partnerShared = await prisma.account.findFirstOrThrow({ where: { name: 'Casa' } });
    const headers = authHeader(owner.token);

    const create = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers,
      payload: {
        description: 'Tentativa',
        amount: 10,
        type: 'expense',
        categoryId: cats.id,
        subCategoryId: sub.id,
        transactionDate: new Date().toISOString().slice(0, 10),
        status: 'confirmed',
        accountId: partnerShared.id,
      },
    });
    expect(create.statusCode).toBe(400);

    const bulk = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers,
      payload: {
        transactions: [{
          description: 'Importada',
          amount: 10,
          type: 'expense',
          categoryId: cats.id,
          subCategoryId: sub.id,
          transactionDate: new Date().toISOString().slice(0, 10),
          status: 'confirmed',
          accountId: partnerShared.id,
        }],
      },
    });
    expect(bulk.statusCode).toBe(400);

    const goal = await app.inject({
      method: 'POST',
      url: '/goals',
      headers,
      payload: { name: 'Meta', targetAmount: 100, accountId: partnerShared.id },
    });
    expect(goal.statusCode).toBe(400);

    expect(await prisma.transaction.count({ where: { accountId: partnerShared.id, userId: owner.userId } })).toBe(0);
  });

  it('orcamentos de categorias personalizadas com o mesmo nome nao duplicam o gasto', async () => {
    const { owner, partner } = await seedFamily();
    const now = new Date();
    const ownerCategory = await prisma.category.create({ data: { name: 'Pets', userId: owner.userId, transactionType: 'expense' } });
    const partnerCategory = await prisma.category.create({ data: { name: 'Pets', userId: partner.userId, transactionType: 'expense' } });
    const sharedAccount = await prisma.account.findFirstOrThrow({ where: { name: 'Casa' } });

    await prisma.budget.createMany({
      data: [
        { userId: owner.userId, categoryId: ownerCategory.id, monthlyLimit: 100, month: now.getMonth() + 1, year: now.getFullYear() },
        { userId: partner.userId, categoryId: partnerCategory.id, monthlyLimit: 50, month: now.getMonth() + 1, year: now.getFullYear(), sharedWithFamily: true },
      ],
    });
    await prisma.transaction.create({
      data: {
        userId: partner.userId,
        accountId: sharedAccount.id,
        description: 'Racao',
        amount: 80,
        type: 'expense',
        status: 'confirmed',
        categoryId: partnerCategory.id,
        transactionDate: now,
        billingDate: now,
      },
    });

    const variance = await app.inject({
      method: 'GET',
      url: '/analytics/budget-variance?scope=family',
      headers: authHeader(owner.token),
    });

    const pets = variance.json().filter((row: { category: string }) => row.category === 'Pets');
    expect(pets).toEqual([expect.objectContaining({ budgetLimit: 150, actualSpent: 80 })]);
  });

  it('investimentos respeitam o escopo familiar: só os compartilhados dos outros membros', async () => {
    const { owner, partner, stranger } = await seedFamily();
    await prisma.investment.createMany({
      data: [
        { userId: owner.userId, name: 'CDB da dona', amount: 1000 },
        { userId: partner.userId, name: 'Tesouro da casa', amount: 2000, sharedWithFamily: true },
        { userId: partner.userId, name: 'Cripto secreta', amount: 300 },
      ],
    });
    const names = (body: { data: Array<{ name: string }> }) => body.data.map((item) => item.name).sort();

    const self = await app.inject({ method: 'GET', url: '/investments', headers: authHeader(owner.token) });
    expect(names(self.json())).toEqual(['CDB da dona']);

    const family = await app.inject({ method: 'GET', url: '/investments?scope=family', headers: authHeader(owner.token) });
    expect(names(family.json())).toEqual(['CDB da dona', 'Tesouro da casa']);

    const member = await app.inject({
      method: 'GET',
      url: `/investments?scope=${partner.userId}`,
      headers: authHeader(owner.token),
    });
    expect(names(member.json())).toEqual(['Tesouro da casa']);

    const forbidden = await app.inject({
      method: 'GET',
      url: `/investments?scope=${owner.userId}`,
      headers: authHeader(stranger.token),
    });
    expect(forbidden.statusCode).toBe(403);
  });

  it('financiamentos respeitam o escopo familiar: só os compartilhados dos outros membros', async () => {
    const { owner, partner } = await seedFamily();
    const loan = { totalAmount: 1000, outstandingAmount: 800, monthlyPayment: 100, installmentsTotal: 10 };
    await prisma.financing.createMany({
      data: [
        { userId: owner.userId, name: 'Carro da dona', ...loan },
        { userId: partner.userId, name: 'Casa da família', ...loan, sharedWithFamily: true },
        { userId: partner.userId, name: 'Empréstimo secreto', ...loan },
      ],
    });
    const names = (body: { data: Array<{ name: string }> }) => body.data.map((item) => item.name).sort();

    const self = await app.inject({ method: 'GET', url: '/financings', headers: authHeader(owner.token) });
    expect(names(self.json())).toEqual(['Carro da dona']);

    const family = await app.inject({ method: 'GET', url: '/financings?scope=family', headers: authHeader(owner.token) });
    expect(names(family.json())).toEqual(['Carro da dona', 'Casa da família']);
  });
});
