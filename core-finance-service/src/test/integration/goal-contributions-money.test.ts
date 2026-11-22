import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser } from './helpers/auth';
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

/** Usuario com plano Pro (sem limites): o billing precisa responder para os servicos criarem contas e metas. */
async function proUser() {
  const user = makeUser(app);
  await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
  return user;
}

/** Conta nasce zerada pela API; o saldo do cenario entra direto no banco (o app so o move por transacoes). */
async function createAccount(token: string, name: string, initialBalance: number) {
  const institutionId = await createInstitution(app, token, `Banco ${name}`);
  const res = await app.inject({
    method: 'POST', url: '/accounts', headers: authHeader(token), payload: { name, type: 'checking', institutionId },
  });
  expect(res.statusCode).toBe(201);
  const account = res.json() as { id: string };
  await prisma.account.update({ where: { id: account.id }, data: { initialBalance } });
  return account;
}

async function createGoal(token: string, accountId?: string) {
  const res = await app.inject({
    method: 'POST', url: '/goals', headers: authHeader(token),
    payload: { name: 'Reserva', type: 'savings', targetAmount: 5000, ...(accountId ? { accountId } : {}) },
  });
  expect(res.statusCode).toBe(201);
  return res.json() as { id: string };
}

function contribute(token: string, goalId: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: `/goals/${goalId}/contributions`, headers: authHeader(token), payload });
}

async function balances(token: string): Promise<Record<string, number>> {
  const res = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(token) });
  return Object.fromEntries(res.json().accounts.map((a: { name: string; balance: number }) => [a.name, a.balance]));
}

async function monthTotals(token: string) {
  const summary = await app.inject({ method: 'GET', url: '/transactions/summary', headers: authHeader(token) });
  const stats = await app.inject({ method: 'GET', url: '/transactions/stats', headers: authHeader(token) });
  return { summary: summary.json(), stats: stats.json() };
}

async function goalProgress(token: string, goalId: string) {
  const res = await app.inject({ method: 'GET', url: `/goals/${goalId}`, headers: authHeader(token) });
  return res.json().currentAmount as number;
}

describe('Jornada: aporte em meta que move dinheiro', () => {
  it('meta COM conta vinculada: vira transferencia, os saldos andam e os totais do mes nao mudam', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const savings = await createAccount(user.token, 'Poupanca', 0);
    const goal = await createGoal(user.token, savings.id);

    const res = await contribute(user.token, goal.id, { amount: 300, fromAccountId: checking.id });

    expect(res.statusCode).toBe(201);
    expect(res.json().transferGroupId).toBeTruthy();
    expect(await balances(user.token)).toEqual({ Corrente: 700, Poupanca: 300 });
    expect(await goalProgress(user.token, goal.id)).toBe(300);
    const legs = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(legs).toHaveLength(2);
    expect(legs.every((l) => l.excludedFromTotals && l.goalContributionId === res.json().contribution.id)).toBe(true);
    const { summary, stats } = await monthTotals(user.token);
    expect(summary).toMatchObject({ totalExpenses: 0, totalIncome: 0 });
    expect(stats).toMatchObject({ income_cents: 0, expenses_cents: 0 });
  });

  it('meta SEM conta vinculada: so a saida da conta de origem, fora dos totais (dinheiro separado, nao gasto)', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const goal = await createGoal(user.token);

    const res = await contribute(user.token, goal.id, { amount: 250, fromAccountId: checking.id });

    expect(res.statusCode).toBe(201);
    expect(await balances(user.token)).toEqual({ Corrente: 750 });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(1);
    const { summary } = await monthTotals(user.token);
    expect(summary).toMatchObject({ totalExpenses: 0, totalIncome: 0 });
    expect(await goalProgress(user.token, goal.id)).toBe(250);
  });

  it('sem conta de origem segue como antes: so o progresso da meta, nenhuma transacao', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const goal = await createGoal(user.token);

    const res = await contribute(user.token, goal.id, { amount: 100 });

    expect(res.statusCode).toBe(201);
    expect(res.json().transferGroupId).toBeUndefined();
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await balances(user.token)).toEqual({ Corrente: 1000 });
    expect(checking.id).toBeTruthy();
  });

  it('nao consome o limite de transacoes do plano gratuito (nem o medidor de uso)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1, goals: 5, accounts: 5 }), 'FREE');
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const goal = await createGoal(user.token);

    for (let i = 0; i < 3; i++) {
      expect((await contribute(user.token, goal.id, { amount: 10, fromAccountId: checking.id })).statusCode).toBe(201);
    }

    const usage = await app.inject({ method: 'GET', url: '/usage', headers: authHeader(user.token) });
    expect(usage.json().transactionsThisMonth).toBe(0);
    // O limite de 1 transacao/mes continua livre para um lancamento de verdade.
    const cat = await prisma.category.create({ data: { name: 'Mercado', isSystem: true, transactionType: 'expense' } });
    const sub = await prisma.category.create({ data: { name: 'Feira', isSystem: true, parentId: cat.id, transactionType: 'expense' } });
    const tx = await app.inject({
      method: 'POST', url: '/transactions', headers: authHeader(user.token),
      payload: { description: 'Almoco', amount: 20, type: 'expense', categoryId: cat.id, subCategoryId: sub.id, transactionDate: new Date().toISOString().slice(0, 10), accountId: checking.id },
    });
    expect(tx.statusCode).toBe(201);
  });

  it('excluir o aporte desfaz o movimento: pontas somem, saldos e progresso voltam', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const savings = await createAccount(user.token, 'Poupanca', 0);
    const goal = await createGoal(user.token, savings.id);
    const res = await contribute(user.token, goal.id, { amount: 300, fromAccountId: checking.id });

    const del = await app.inject({
      method: 'DELETE', url: `/goals/${goal.id}/contributions/${res.json().contribution.id}`, headers: authHeader(user.token),
    });

    expect(del.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await balances(user.token)).toEqual({ Corrente: 1000, Poupanca: 0 });
    expect(await goalProgress(user.token, goal.id)).toBe(0);
  });

  it('excluir uma ponta em Transacoes desfaz o aporte inteiro: o progresso da meta volta', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const savings = await createAccount(user.token, 'Poupanca', 0);
    const goal = await createGoal(user.token, savings.id);
    await contribute(user.token, goal.id, { amount: 300, fromAccountId: checking.id });
    const leg = await prisma.transaction.findFirstOrThrow({ where: { userId: user.userId, type: 'expense' } });

    const del = await app.inject({ method: 'DELETE', url: `/transactions/${leg.id}`, headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.goalContribution.count({ where: { userId: user.userId } })).toBe(0);
    expect(await balances(user.token)).toEqual({ Corrente: 1000, Poupanca: 0 });
    expect(await goalProgress(user.token, goal.id)).toBe(0);
  });

  it('excluir a META mantem o movimento de conta que aconteceu (vira transferencia comum)', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const savings = await createAccount(user.token, 'Poupanca', 0);
    const goal = await createGoal(user.token, savings.id);
    await contribute(user.token, goal.id, { amount: 300, fromAccountId: checking.id });

    const del = await app.inject({ method: 'DELETE', url: `/goals/${goal.id}`, headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    const legs = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(legs).toHaveLength(2);
    expect(legs.every((l) => l.goalContributionId === null && l.transferGroupId !== null)).toBe(true);
    expect(await balances(user.token)).toEqual({ Corrente: 700, Poupanca: 300 });
  });

  it('a transacao gerada nao pode ser editada (como toda transferencia)', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const goal = await createGoal(user.token);
    await contribute(user.token, goal.id, { amount: 100, fromAccountId: checking.id });
    const leg = await prisma.transaction.findFirstOrThrow({ where: { userId: user.userId } });

    const edit = await app.inject({
      method: 'PUT', url: `/transactions/${leg.id}`, headers: authHeader(user.token), payload: { description: 'Mudei' },
    });

    expect(edit.statusCode).toBe(409);
  });

  it('recusas: mesma conta nos dois lados (400), conta de outro usuario (400), conta conectada ao banco (409) e caixa da corretora como origem (400), sem gravar nada', async () => {
    const user = await proUser();
    const other = await proUser();
    const savings = await createAccount(user.token, 'Poupanca', 0);
    const foreign = await createAccount(other.token, 'Do outro', 500);
    const bank = await prisma.account.create({ data: { userId: user.userId, name: 'Banco', type: 'checking', source: 'open_finance' } });
    const broker = await prisma.account.create({ data: { userId: user.userId, name: 'Corretora', type: 'investment', source: 'manual' } });
    const linked = await createGoal(user.token, savings.id);
    const free = await createGoal(user.token);

    const same = await contribute(user.token, linked.id, { amount: 50, fromAccountId: savings.id });
    const stranger = await contribute(user.token, free.id, { amount: 50, fromAccountId: foreign.id });
    const connected = await contribute(user.token, free.id, { amount: 50, fromAccountId: bank.id });
    const fromBroker = await contribute(user.token, free.id, { amount: 50, fromAccountId: broker.id });

    expect(same.statusCode).toBe(400);
    expect(stranger.statusCode).toBe(400);
    expect(connected.statusCode).toBe(409);
    expect(connected.json().message).toContain('sem conta de origem');
    expect(fromBroker.statusCode).toBe(400);
    expect(fromBroker.json().message).toContain('caixa da corretora');
    expect(await prisma.goalContribution.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('o CSV rotula as pontas como Aporte em meta', async () => {
    const user = await proUser();
    const checking = await createAccount(user.token, 'Corrente', 1000);
    const goal = await createGoal(user.token);
    await contribute(user.token, goal.id, { amount: 100, fromAccountId: checking.id });

    const csv = await app.inject({ method: 'GET', url: '/transactions/export', headers: authHeader(user.token) });

    expect(csv.body).toContain('Aporte na meta Reserva');
    expect(csv.body).toContain(';Aporte em meta;-100,00;');
  });
});
