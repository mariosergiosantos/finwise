import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, createInstitution, makeUser, seedSystemCategories } from './helpers/auth';
import type { TransferDetectionService } from '../../modules/transfer-detection/transfer-detection.service';
import { freeFeatures, proFeatures, resetWiremock, stubBillingFeatures } from './helpers/wiremock';

let app: FastifyInstance;
let prisma: PrismaClient;
let detection: TransferDetectionService;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
  // Depois do runtime (que faz jest.resetModules): um import no topo carregaria um segundo Prisma Client.
  ({ transferDetectionService: detection } = await import('../../modules/transfer-detection/transfer-detection.service'));
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

/** Conta nasce zerada pela API; o saldo do cenario entra direto no banco (o app so o move por transacoes). */
async function createAccount(token: string, name: string, type: string, initialBalance: number) {
  const institutionId = await createInstitution(app, token, `Banco ${name}`);
  const res = await app.inject({
    method: 'POST',
    url: '/accounts',
    headers: authHeader(token),
    payload: { name, type, institutionId },
  });
  expect(res.statusCode).toBe(201);
  const account = res.json() as { id: string };
  await prisma.account.update({ where: { id: account.id }, data: { initialBalance } });
  return account;
}

async function balances(token: string): Promise<Record<string, number>> {
  const res = await app.inject({ method: 'GET', url: '/accounts/summary', headers: authHeader(token) });
  expect(res.statusCode).toBe(200);
  return Object.fromEntries(res.json().accounts.map((a: { name: string; balance: number }) => [a.name, a.balance]));
}

function transfer(token: string, payload: Record<string, unknown>) {
  return app.inject({ method: 'POST', url: '/transactions/transfers', headers: authHeader(token), payload });
}

describe('Jornada: transferencia entre contas proprias', () => {
  it('move o saldo entre as contas sem virar gasto nem receita', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const checking = await createAccount(user.token, 'Conta Corrente', 'checking', 1000);
    const card = await createAccount(user.token, 'Cartao Roxo', 'credit_card', -400);

    // Um gasto de verdade no mesmo mes, para comparar com os totais depois da transferencia.
    await prisma.transaction.create({
      data: {
        userId: user.userId, description: 'Mercado', amount: 100, type: 'expense', categoryId: cats.parentId,
        accountId: checking.id, transactionDate: new Date('2026-11-02'), billingDate: new Date('2026-11-02'), status: 'confirmed',
      },
    });
    await prisma.budget.create({
      data: { userId: user.userId, categoryId: cats.parentId, monthlyLimit: 500, month: 11, year: 2026 },
    });
    expect(await balances(user.token)).toEqual({ 'Conta Corrente': 900, 'Cartao Roxo': -400 });

    const res = await transfer(user.token, {
      fromAccountId: checking.id, toAccountId: card.id, amount: 400, date: '2026-11-10', description: 'Fatura',
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.transferGroupId).toEqual(expect.any(String));
    expect(body.outflow).toMatchObject({ type: 'expense', amount: 400, excludedFromTotals: true, description: 'Transferência para Cartao Roxo · Fatura' });
    expect(body.inflow).toMatchObject({ type: 'income', amount: 400, excludedFromTotals: true, transferGroupId: body.transferGroupId });

    // A fatura foi paga: o cartao zera e a conta corrente cai.
    expect(await balances(user.token)).toEqual({ 'Conta Corrente': 500, 'Cartao Roxo': 0 });

    // Totais do mes, orcamento e resumo seguem iguais: so o gasto de R$ 100 conta.
    const summary = await app.inject({
      method: 'GET', url: '/transactions/summary?month=11&year=2026', headers: authHeader(user.token),
    });
    expect(summary.json()).toMatchObject({ totalExpenses: 100, totalIncome: 0, balance: -100 });
    const variance = await app.inject({
      method: 'GET', url: '/analytics/budget-variance?month=11&year=2026', headers: authHeader(user.token),
    });
    expect(variance.json()).toEqual([expect.objectContaining({ budgetLimit: 500, actualSpent: 100 })]);

    // A listagem mostra as duas pontas, ligadas.
    const list = await app.inject({
      method: 'GET', url: '/transactions?month=11&year=2026', headers: authHeader(user.token),
    });
    const legs = list.json().data.filter((t: { transferGroupId: string | null }) => t.transferGroupId);
    expect(legs).toHaveLength(2);
    expect(new Set(legs.map((t: { transferGroupId: string }) => t.transferGroupId)).size).toBe(1);
  });

  it('excluir uma ponta exclui a outra e devolve os saldos', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const a = await createAccount(user.token, 'Conta A', 'checking', 300);
    const b = await createAccount(user.token, 'Conta B', 'savings', 0);

    const created = await transfer(user.token, { fromAccountId: a.id, toAccountId: b.id, amount: 120, date: '2026-11-10' });
    expect(await balances(user.token)).toEqual({ 'Conta A': 180, 'Conta B': 120 });

    const del = await app.inject({
      method: 'DELETE', url: `/transactions/${created.json().inflow.id}`, headers: authHeader(user.token),
    });
    expect(del.statusCode).toBe(204);

    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
    expect(await balances(user.token)).toEqual({ 'Conta A': 300, 'Conta B': 0 });
  });

  it('nao deixa editar uma ponta da transferencia (409)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const a = await createAccount(user.token, 'Conta A', 'checking', 300);
    const b = await createAccount(user.token, 'Conta B', 'savings', 0);
    const created = await transfer(user.token, { fromAccountId: a.id, toAccountId: b.id, amount: 120, date: '2026-11-10' });

    const edit = await app.inject({
      method: 'PUT',
      url: `/transactions/${created.json().outflow.id}`,
      headers: authHeader(user.token),
      payload: { amount: 999 },
    });

    expect(edit.statusCode).toBe(409);
    expect(await balances(user.token)).toEqual({ 'Conta A': 180, 'Conta B': 120 });
  });

  it('recusa contas iguais, valor invalido e conta de outro usuario', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    const other = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubBillingFeatures(WIREMOCK_URL, other.userId, proFeatures());
    const a = await createAccount(user.token, 'Conta A', 'checking', 300);
    const b = await createAccount(user.token, 'Conta B', 'savings', 0);
    const foreign = await createAccount(other.token, 'Conta de outro', 'checking', 0);

    expect((await transfer(user.token, { fromAccountId: a.id, toAccountId: a.id, amount: 10, date: '2026-11-10' })).statusCode).toBe(400);
    expect((await transfer(user.token, { fromAccountId: a.id, toAccountId: b.id, amount: 0, date: '2026-11-10' })).statusCode).toBe(400);
    expect((await transfer(user.token, { fromAccountId: a.id, toAccountId: foreign.id, amount: 10, date: '2026-11-10' })).statusCode).toBe(400);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('recusa conta conectada ao banco (409), sem criar nada', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const a = await createAccount(user.token, 'Conta A', 'checking', 300);
    const connected = await prisma.account.create({
      data: { userId: user.userId, name: 'Banco conectado', type: 'checking', source: 'open_finance', externalId: 'ext-1' },
    });

    const res = await transfer(user.token, { fromAccountId: a.id, toAccountId: connected.id, amount: 10, date: '2026-11-10' });

    expect(res.statusCode).toBe(409);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('exige autenticacao (401)', async () => {
    const res = await app.inject({ method: 'POST', url: '/transactions/transfers', payload: {} });
    expect(res.statusCode).toBe(401);
  });

  it('nao consome o limite de transacoes do mes do plano gratuito', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1, accounts: 5 }));
    const a = await createAccount(user.token, 'Conta A', 'checking', 300);
    const b = await createAccount(user.token, 'Conta B', 'savings', 0);

    expect((await transfer(user.token, { fromAccountId: a.id, toAccountId: b.id, amount: 50, date: '2026-11-10' })).statusCode).toBe(201);
    expect((await transfer(user.token, { fromAccountId: a.id, toAccountId: b.id, amount: 50, date: '2026-11-11' })).statusCode).toBe(201);

    // O limite de 1 transacao segue livre para um lancamento de verdade.
    const real = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: {
        description: 'Mercado', amount: 20, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId,
        transactionDate: '2026-11-12', billingDate: '2026-11-12', status: 'confirmed', accountId: a.id,
      },
    });
    expect(real.statusCode).toBe(201);
  });
});

describe('Jornada: o banco tirou só um lado dos totais', () => {
  async function seed() {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institution = (name: string) => prisma.institution.create({ data: { userId: user.userId, name, sigla: name.slice(0, 3), color: '#000000' } });
    const bank = await prisma.account.create({ data: { userId: user.userId, name: 'Corrente', type: 'checking', institutionId: (await institution('Bradesco')).id } });
    const card = await prisma.account.create({ data: { userId: user.userId, name: 'BLACK', type: 'credit_card', institutionId: (await institution('Itaú')).id } });
    const add = (accountId: string, type: 'expense' | 'income', description: string, over: object = {}) =>
      prisma.transaction.create({
        data: { userId: user.userId, accountId, type, description, amount: 450, status: 'confirmed', transactionDate: new Date('2026-11-10T00:00:00Z'), billingDate: new Date('2026-11-10T00:00:00Z'), ...over },
      });
    const paid = await add(bank.id, 'expense', 'PAGTO ELETRON  COBRANCA - ITAU UNIBANCO HOLDING S.A. - DOCTO: 1');
    const credit = await add(card.id, 'income', 'Pagamento recebido', { excludedFromTotals: true, exclusionReason: 'bill_payment' });
    const expenses = async () => {
      const res = await app.inject({ method: 'GET', url: '/transactions/summary?year=2026&month=11', headers: authHeader(user.token) });
      return res.json().totalExpenses;
    };
    return { user, paid, credit, expenses };
  }
  const row = (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id } });

  it('a fatura paga deixa de contar como gasto e a linha do cartão não muda', async () => {
    const { user, paid, credit, expenses } = await seed();
    expect(await expenses()).toBe(450);

    await detection.detectForUser(user.userId, { apply: true });

    expect(await expenses()).toBe(0);
    expect(await row(paid.id)).toMatchObject({ excludedFromTotals: true, exclusionReason: 'bill_payment', pairedTransactionId: credit.id });
    expect(await row(credit.id)).toMatchObject({ pairedTransactionId: null, updatedAt: credit.updatedAt });
  });

  it('devolver aos totais pela tela vale: a detecção não marca de novo e o cartão continua fora', async () => {
    const { user, paid, credit, expenses } = await seed();
    await detection.detectForUser(user.userId, { apply: true });

    const res = await app.inject({ method: 'PUT', url: `/transactions/${paid.id}`, headers: authHeader(user.token), payload: { excludedFromTotals: false } });
    expect(res.statusCode).toBe(200);
    await detection.detectForUser(user.userId, { apply: true });

    expect(await expenses()).toBe(450);
    expect(await row(credit.id)).toMatchObject({ excludedFromTotals: true, exclusionReason: 'bill_payment' });
  });

  it('outra pessoa com o mesmo valor não entra no par', async () => {
    const { user, credit } = await seed();
    const other = makeUser(app);
    const account = await prisma.account.create({ data: { userId: other.userId, name: 'Corrente', type: 'checking' } });
    await prisma.transaction.create({
      data: { userId: other.userId, accountId: account.id, type: 'expense', description: 'Pagamento de fatura', amount: 450, status: 'confirmed', transactionDate: new Date('2026-11-10T00:00:00Z'), billingDate: new Date('2026-11-10T00:00:00Z') },
    });
    expect((await detection.detectForUser(other.userId, { apply: true })).changedTransactionIds).toEqual([]);
    expect((await detection.detectForUser(user.userId)).autoPairs[0].income.id).toBe(credit.id);
  });
});
