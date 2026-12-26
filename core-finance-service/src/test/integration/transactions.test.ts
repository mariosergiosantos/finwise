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
  findWiremockRequests,
  freeFeatures,
  proFeatures,
  resetWiremock,
  stubAiCategorize,
  stubAuthConsent,
  stubBillingFeatures,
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

function txPayload(categoryId: string, overrides: Record<string, unknown> = {}) {
  return {
    description: 'Almoco no restaurante',
    amount: 42.5,
    type: 'expense',
    categoryId,
    transactionDate: '2026-05-10',
    status: 'confirmed',
    ...overrides,
  };
}

describe('Jornada: criar transacao', () => {
  it('cria transacao resolvendo categoria e persiste no banco (PRO, sem limite)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const res = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId),
    });

    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body).toMatchObject({ description: 'Almoco no restaurante', amount: 42.5, type: 'expense' });
    expect(body.categoryId).toBe(cats.parentId);

    const rows = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].amount)).toBe(42.5);
  });

  it('bloqueia criacao com 402 quando o limite mensal de transacoes e atingido', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    // limite = 1 transacao/mes
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1 }), 'FREE');

    const first = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId),
    });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, { description: 'Outra' }),
    });
    expect(second.statusCode).toBe(402);
    expect(second.json()).toMatchObject({ featureKey: 'transactions_per_month', limit: 1, current: 1 });

    const count = await prisma.transaction.count({ where: { userId: user.userId } });
    expect(count).toBe(1);
  });

  it('exige autenticacao (401 sem token)', async () => {
    const res = await app.inject({ method: 'POST', url: '/transactions', payload: {} });
    expect(res.statusCode).toBe(401);
  });
});

describe('Jornada: editar transacao respeita a cota mensal (BIL-04)', () => {
  it('mover para um mes cheio devolve 402 e mantem a data', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1 }), 'FREE');

    const may = await app.inject({ method: 'POST', url: '/transactions', headers: authHeader(user.token), payload: txPayload(cats.parentId) });
    const june = await app.inject({ method: 'POST', url: '/transactions', headers: authHeader(user.token), payload: txPayload(cats.parentId, { transactionDate: '2026-06-10' }) });
    expect(may.statusCode).toBe(201);
    expect(june.statusCode).toBe(201);

    const moved = await app.inject({
      method: 'PUT',
      url: `/transactions/${june.json().id}`,
      headers: authHeader(user.token),
      payload: { transactionDate: '2026-05-20' },
    });

    expect(moved.statusCode).toBe(402);
    expect(moved.json()).toMatchObject({ featureKey: 'transactions_per_month', limit: 1, current: 1 });
    const row = await prisma.transaction.findUniqueOrThrow({ where: { id: june.json().id } });
    expect(row.transactionDate.toISOString().slice(0, 10)).toBe('2026-06-10');
  });

  it('ajuste de saldo nao vira lancamento comum (409)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1 }), 'FREE');
    const adjustment = await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Ajuste de saldo',
        amount: 100,
        type: 'income',
        transactionDate: new Date('2026-05-10'),
        billingDate: new Date('2026-05-10'),
        excludedFromTotals: true,
        exclusionReason: 'balance_adjustment',
      },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/transactions/${adjustment.id}`,
      headers: authHeader(user.token),
      payload: { excludedFromTotals: false },
    });

    expect(res.statusCode).toBe(409);
    const row = await prisma.transaction.findUniqueOrThrow({ where: { id: adjustment.id } });
    expect(row).toMatchObject({ excludedFromTotals: true, exclusionReason: 'balance_adjustment' });
  });
});

describe('Jornada: cartao manual com ciclo de fatura', () => {
  it('a compra cai na fatura pelo fechamento/vencimento e a edicao da data recalcula', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);

    // Cartao fecha dia 10 e vence dia 17
    const card = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Roxinho', type: 'credit_card', institutionId, closingDay: 10, dueDay: 17, creditLimit: 5000 },
    });
    expect(card.statusCode).toBe(201);
    expect(card.json()).toMatchObject({ closingDay: 10, dueDay: 17, creditLimit: 5000 });
    const accountId = card.json().id;

    // Antes do fechamento: fatura do proprio mes. Depois: do mes seguinte.
    const before = await app.inject({ method: 'POST', url: '/transactions', headers: authHeader(user.token), payload: txPayload(cats.parentId, { transactionDate: '2026-11-05', accountId }) });
    const after = await app.inject({ method: 'POST', url: '/transactions', headers: authHeader(user.token), payload: txPayload(cats.parentId, { transactionDate: '2026-11-11', accountId }) });
    expect(before.statusCode).toBe(201);
    expect(after.statusCode).toBe(201);

    const rowOf = async (id: string) => prisma.transaction.findUniqueOrThrow({ where: { id } });
    expect((await rowOf(before.json().id)).billingDate.toISOString().slice(0, 10)).toBe('2026-11-17');
    expect((await rowOf(after.json().id)).billingDate.toISOString().slice(0, 10)).toBe('2026-12-17');

    // Mover a compra para antes do fechamento recalcula a fatura
    const moved = await app.inject({ method: 'PUT', url: `/transactions/${after.json().id}`, headers: authHeader(user.token), payload: { transactionDate: '2026-11-09' } });
    expect(moved.statusCode).toBe(200);
    expect((await rowOf(after.json().id)).billingDate.toISOString().slice(0, 10)).toBe('2026-11-17');
  });

  it('fechamento sem vencimento e recusado (400)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);

    const res = await app.inject({
      method: 'POST',
      url: '/accounts',
      headers: authHeader(user.token),
      payload: { name: 'Roxinho', type: 'credit_card', institutionId, closingDay: 10 },
    });

    expect(res.statusCode).toBe(400);
  });
});

describe('Jornada: listar, filtrar e resumir transacoes', () => {
  async function seedTwo(userId: string, parentId: string) {
    await prisma.transaction.createMany({
      data: [
        {
          userId,
          description: 'Mercado',
          amount: 100,
          type: 'expense',
          categoryId: parentId,
          transactionDate: new Date('2026-05-05'),
          billingDate: new Date('2026-05-05'),
          status: 'confirmed',
        },
        {
          userId,
          description: 'Salario',
          amount: 5000,
          type: 'income',
          categoryId: parentId,
          transactionDate: new Date('2026-05-01'),
          billingDate: new Date('2026-05-01'),
          status: 'confirmed',
        },
      ],
    });
  }

  it('lista com paginacao e filtra por tipo', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seedTwo(user.userId, cats.parentId);

    const all = await app.inject({
      method: 'GET',
      url: '/transactions?page=1&limit=10',
      headers: authHeader(user.token),
    });
    expect(all.statusCode).toBe(200);
    expect(all.json().meta).toMatchObject({ page: 1, limit: 10, total: 2 });

    const onlyIncome = await app.inject({
      method: 'GET',
      url: '/transactions?type=income',
      headers: authHeader(user.token),
    });
    expect(onlyIncome.json().data).toHaveLength(1);
    expect(onlyIncome.json().data[0].description).toBe('Salario');
  });

  it.each([
    ['limit=999999999', '?limit=999999999'],
    ['limit=-1', '?limit=-1'],
    ['page=0', '?page=0'],
    ['page=-1', '?page=-1'],
  ])('rejeita paginacao invalida com 400 (%s)', async (_label, query) => {
    const user = makeUser(app);

    const res = await app.inject({
      method: 'GET',
      url: `/transactions${query}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(400);
  });

  it('aceita paginacao valida nos limites (200)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seedTwo(user.userId, cats.parentId);

    const res = await app.inject({
      method: 'GET',
      url: '/transactions?page=1&limit=100',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().meta).toMatchObject({ page: 1, limit: 100 });
  });

  it('summary consolida totais e breakdown por categoria', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seedTwo(user.userId, cats.parentId);

    const res = await app.inject({
      method: 'GET',
      url: '/transactions/summary?month=5&year=2026',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ totalExpenses: 100, totalIncome: 5000, balance: 4900 });
    expect(res.json().categoryBreakdown[0]).toMatchObject({ name: 'Alimentacao', total: 5100, income: 5000, expense: 100 });
  });

  it('stats retorna receitas/despesas/burn rate', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Gasto de hoje',
        amount: 30,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date(),
        billingDate: new Date(),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'GET',
      url: '/transactions/stats',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ expenses_cents: 3000 });
    expect(res.json().burn_rate).toHaveProperty('daily_avg_cents');
  });

  it('stats e fluxo de caixa por mes: cada mes mostra so o seu, comparavel com o anterior', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const row = (description: string, amount: number, type: 'income' | 'expense', date: string) => ({
      userId: user.userId,
      description,
      amount,
      type,
      categoryId: cats.parentId,
      transactionDate: new Date(date),
      billingDate: new Date(date),
      status: 'confirmed' as const,
    });
    await prisma.transaction.createMany({
      data: [
        row('Salario de outubro', 5000, 'income', '2026-10-05'),
        row('Mercado de outubro', 800, 'expense', '2026-10-20'),
        row('Salario de novembro', 5200, 'income', '2026-11-05'),
        row('Mercado de novembro', 1000, 'expense', '2026-11-12'),
        // Datado de um mes futuro: nao entra nos totais de outubro nem de novembro.
        row('Compra de dezembro', 999, 'expense', '2026-12-03'),
      ],
    });

    const stats = async (query: string) => {
      const res = await app.inject({ method: 'GET', url: `/transactions/stats${query}`, headers: authHeader(user.token) });
      expect(res.statusCode).toBe(200);
      return res.json();
    };

    const october = await stats('?month=10&year=2026');
    expect(october).toMatchObject({ income_cents: 500000, expenses_cents: 80000, balance_cents: 420000 });
    // Mes fechado: 800 / 31 dias, e a projecao e o proprio total.
    expect(october.burn_rate).toEqual({ daily_avg_cents: Math.round((800 / 31) * 100), projected_month_cents: 80000 });

    const november = await stats('?month=11&year=2026');
    expect(november).toMatchObject({ income_cents: 520000, expenses_cents: 100000 });

    // Fluxo de caixa dos 6 meses terminando em novembro: outubro e novembro com os valores certos.
    const flow = await app.inject({
      method: 'GET', url: '/analytics/summary?month=11&year=2026', headers: authHeader(user.token),
    });
    expect(flow.statusCode).toBe(200);
    const months = flow.json() as Array<{ income: number; expenses: number }>;
    expect(months).toHaveLength(6);
    expect(months.slice(-2)).toEqual([
      { month: expect.any(String), income: 5000, expenses: 800 },
      { month: expect.any(String), income: 5200, expenses: 1000 },
    ]);
  });

  it('cartao: compra e parcelas aparecem no mes em que aconteceram, nao no da fatura', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const card = (description: string, amount: number, date: string, billing: string, installment?: [number, number]) => ({
      userId: user.userId,
      description,
      amount,
      type: 'expense' as const,
      categoryId: cats.parentId,
      transactionDate: new Date(date),
      // O banco informa o mes da fatura: a compra de novembro so vence em dezembro.
      billingDate: new Date(billing),
      installmentNumber: installment?.[0] ?? null,
      installmentsTotal: installment?.[1] ?? null,
      status: 'confirmed' as const,
    });
    await prisma.transaction.createMany({
      data: [
        card('Compra a vista', 70, '2026-11-14', '2026-12-01'),
        card('Notebook 4/6', 300, '2026-11-24', '2026-12-01', [4, 6]),
        card('Notebook 5/6', 300, '2026-12-24', '2027-01-01', [5, 6]),
      ],
    });

    const list = async (month: number) => {
      const res = await app.inject({
        method: 'GET', url: `/transactions?month=${month}&year=2026`, headers: authHeader(user.token),
      });
      expect(res.statusCode).toBe(200);
      return (res.json().data as Array<{ description: string }>).map((row) => row.description).sort();
    };

    expect(await list(11)).toEqual(['Compra a vista', 'Notebook 4/6']);
    expect(await list(12)).toEqual(['Notebook 5/6']);

    // Na visao por fatura o mes e o da fatura: dezembro traz a compra a vista e a parcela 4/6, e o total fecha.
    const invoice = await app.inject({
      method: 'GET', url: '/transactions?month=12&year=2026&view=invoice', headers: authHeader(user.token),
    });
    expect(invoice.statusCode).toBe(200);
    expect((invoice.json().data as Array<{ description: string }>).map((row) => row.description).sort()).toEqual([
      'Compra a vista',
      'Notebook 4/6',
    ]);
    const invoiceSummary = await app.inject({
      method: 'GET', url: '/transactions/summary?month=12&year=2026&view=invoice', headers: authHeader(user.token),
    });
    expect(invoiceSummary.json()).toMatchObject({ totalExpenses: 370, invoiceTotal: 370 });

    // O resumo e o gasto por mes seguem a mesma regra da lista.
    const flow = await app.inject({
      method: 'GET', url: '/analytics/summary?month=12&year=2026', headers: authHeader(user.token),
    });
    const months = flow.json() as Array<{ expenses: number }>;
    expect(months.slice(-2).map((month) => month.expenses)).toEqual([370, 300]);
  });

  it('cartao: a visao por fatura segue a fatura que o banco vinculou, mesmo com billingDate diferente', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const account = await prisma.account.create({ data: { userId: user.userId, name: 'Cartao', type: 'credit_card' } });
    const bill = await prisma.creditCardBill.create({
      data: { userId: user.userId, accountId: account.id, externalId: 'bill-out', dueDate: new Date('2026-10-03'), totalAmount: 300 },
    });
    const row = (description: string, amount: number, type: 'income' | 'expense', billingDate: string, billId?: string) => ({
      userId: user.userId,
      accountId: account.id,
      description,
      amount,
      type,
      categoryId: cats.parentId,
      transactionDate: new Date('2026-09-20'),
      billingDate: new Date(billingDate),
      billId: billId ?? null,
      status: 'confirmed' as const,
    });
    await prisma.transaction.createMany({
      data: [
        // O banco vinculou as duas a fatura que vence em outubro; o billingDate previsto de uma delas esta errado.
        row('Compra na fatura', 400, 'expense', '2026-10-01', bill.id),
        row('Compra com previsao errada', 100, 'expense', '2026-11-01', bill.id),
        row('Estorno', 200, 'income', '2026-10-01', bill.id),
        // Sem fatura vinculada, vale o mes de cobranca informado.
        row('Compra sem fatura', 50, 'expense', '2026-10-01'),
      ],
    });

    const summary = await app.inject({
      method: 'GET',
      url: `/transactions/summary?month=10&year=2026&account_id=${account.id}&view=invoice`,
      headers: authHeader(user.token),
    });
    expect(summary.statusCode).toBe(200);
    // 400 + 100 + 50 de despesas, menos 200 de estorno.
    // O banco informou 300 para a fatura: o app mostra a diferenca (as transacoes somam 350).
    expect(summary.json()).toMatchObject({
      totalExpenses: 550, totalIncome: 200, invoiceTotal: 350, invoiceBankTotal: 300, invoiceDifference: -50,
    });

    const list = await app.inject({
      method: 'GET',
      url: `/transactions?month=11&year=2026&account_id=${account.id}&view=invoice`,
      headers: authHeader(user.token),
    });
    expect(list.json().data).toHaveLength(0);
  });

  it('stats recusa mes invalido (400)', async () => {
    const user = makeUser(app);

    const res = await app.inject({ method: 'GET', url: '/transactions/stats?month=13&year=2026', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(400);
  });

  it('analytics retorna transacoes do usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seedTwo(user.userId, cats.parentId);

    const res = await app.inject({
      method: 'GET',
      url: '/transactions/analytics',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(2);
  });
});

describe('Jornada: atualizar e excluir transacao', () => {
  it('atualiza descricao/valor e reflete no banco', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const created = await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Original',
        amount: 10,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/transactions/${created.id}`,
      headers: authHeader(user.token),
      payload: { description: 'Editada', amount: 99 },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ description: 'Editada', amount: 99 });

    const row = await prisma.transaction.findUnique({ where: { id: created.id } });
    expect(row?.description).toBe('Editada');
  });

  it('retorna 404 ao atualizar transacao de outro usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const owner = makeUser(app);
    const intruder = makeUser(app);
    const created = await prisma.transaction.create({
      data: {
        userId: owner.userId,
        description: 'Alheia',
        amount: 10,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/transactions/${created.id}`,
      headers: authHeader(intruder.token),
      payload: { description: 'Hack' },
    });
    expect(res.statusCode).toBe(404);
  });

  it('exclui transacao (204) e remove do banco', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const created = await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Para excluir',
        amount: 10,
        type: 'expense',
        categoryId: cats.parentId,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'DELETE',
      url: `/transactions/${created.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { id: created.id } })).toBe(0);
  });
});

describe('Jornada: criacao em lote (bulk) com limit gate', () => {
  it('cria em lote quando ha categoria+subcategoria validas', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: {
        transactions: [
          {
            description: 'Importada 1',
            amount: 20,
            type: 'expense',
            categoryId: cats.parentId,
            subCategoryId: cats.subId,
            transactionDate: '2026-05-10',
          },
          {
            description: 'Importada 2',
            amount: 30,
            type: 'expense',
            categoryId: cats.parentId,
            subCategoryId: cats.subId,
            transactionDate: '2026-05-11',
          },
        ],
      },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ count: 2 });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(2);
  });

  it('roda a detecção de transferências: pagamento da fatura e crédito no cartão, em lotes separados, saem dos totais', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const checking = await prisma.account.create({ data: { userId: user.userId, name: 'Corrente', type: 'checking' } });
    const card = await prisma.account.create({ data: { userId: user.userId, name: 'Cartao', type: 'credit_card' } });
    const row = (accountId: string, description: string, type: 'expense' | 'income') => ({
      description, amount: 1000, type, categoryId: cats.parentId, subCategoryId: cats.subId,
      transactionDate: '2026-11-10', accountId,
    });

    const first = await app.inject({
      method: 'POST', url: '/transactions/bulk', headers: authHeader(user.token),
      payload: { transactions: [row(checking.id, 'PAGAMENTO FATURA CARTAO', 'expense')] },
    });
    const second = await app.inject({
      method: 'POST', url: '/transactions/bulk', headers: authHeader(user.token),
      payload: { transactions: [row(card.id, 'PAGAMENTO RECEBIDO', 'income')] },
    });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);

    const legs = await prisma.transaction.findMany({ where: { userId: user.userId }, orderBy: { type: 'asc' } });
    expect(legs).toHaveLength(2);
    for (const leg of legs) {
      expect(leg).toMatchObject({ excludedFromTotals: true, exclusionReason: 'bill_payment' });
    }
    expect(legs[0].pairedTransactionId).toBe(legs[1].id);
  });

  it('a detecção do lote não remarca par antigo sem relação com o arquivo', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const checking = await prisma.account.create({ data: { userId: user.userId, name: 'Corrente', type: 'checking' } });
    const card = await prisma.account.create({ data: { userId: user.userId, name: 'Cartao', type: 'credit_card' } });
    // Par elegivel ja no banco (ex.: desfeito pelo --undo do backfill), dentro da janela alargada pelo lote.
    const base = { userId: user.userId, amount: 700, categoryId: cats.parentId, subCategoryId: cats.subId, status: 'confirmed' as const };
    await prisma.transaction.createMany({
      data: [
        { ...base, accountId: checking.id, type: 'expense', description: 'PAGAMENTO FATURA CARTAO', transactionDate: new Date('2026-09-01'), billingDate: new Date('2026-09-01') },
        { ...base, accountId: card.id, type: 'income', description: 'PAGAMENTO RECEBIDO', transactionDate: new Date('2026-09-01'), billingDate: new Date('2026-09-01') },
      ],
    });

    const res = await app.inject({
      method: 'POST', url: '/transactions/bulk', headers: authHeader(user.token),
      payload: {
        transactions: [{
          description: 'Mercado', amount: 50, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId,
          transactionDate: '2026-08-25', accountId: checking.id,
        }],
      },
    });
    expect(res.statusCode).toBe(201);

    const old = await prisma.transaction.findMany({ where: { userId: user.userId, amount: 700 } });
    expect(old.map((leg) => leg.excludedFromTotals)).toEqual([false, false]);
  });

  it('bloqueia o lote com 402 quando excede o restante do limite mensal', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures({ transactions: 1 }), 'FREE');

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: {
        transactions: [
          {
            description: 'A',
            amount: 20,
            type: 'expense',
            categoryId: cats.parentId,
            subCategoryId: cats.subId,
            transactionDate: '2026-05-10',
          },
          {
            description: 'B',
            amount: 30,
            type: 'expense',
            categoryId: cats.parentId,
            subCategoryId: cats.subId,
            transactionDate: '2026-05-11',
          },
        ],
      },
    });
    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'transactions_per_month', remaining: 1 });
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });
});

describe('Jornada: transacoes vinculadas a conta', () => {
  it('cria transacao com accountId e retorna a conta vinculada (account: {id, name, type})', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Nubank', type: 'checking' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/transactions',
      headers: authHeader(user.token),
      payload: txPayload(cats.parentId, { accountId: account.id }),
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({
      accountId: account.id,
      account: { id: account.id, name: 'Nubank', type: 'checking' },
    });
  });

  it('filtra listagem por account_id', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const accountA = await prisma.account.create({
      data: { userId: user.userId, name: 'Conta A', type: 'checking' },
    });
    const accountB = await prisma.account.create({
      data: { userId: user.userId, name: 'Conta B', type: 'checking' },
    });
    await prisma.transaction.createMany({
      data: [
        {
          userId: user.userId,
          description: 'Da conta A',
          amount: 10,
          type: 'expense',
          categoryId: cats.parentId,
          accountId: accountA.id,
          transactionDate: new Date('2026-05-01'),
          billingDate: new Date('2026-05-01'),
          status: 'confirmed',
        },
        {
          userId: user.userId,
          description: 'Da conta B',
          amount: 20,
          type: 'expense',
          categoryId: cats.parentId,
          accountId: accountB.id,
          transactionDate: new Date('2026-05-02'),
          billingDate: new Date('2026-05-02'),
          status: 'confirmed',
        },
      ],
    });

    const res = await app.inject({
      method: 'GET',
      url: `/transactions?account_id=${accountA.id}`,
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(1);
    expect(res.json().data[0].description).toBe('Da conta A');
  });

  it('desvincula a transacao (accountId null) quando a conta e excluida', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Sera excluida', type: 'checking' },
    });
    const tx = await prisma.transaction.create({
      data: {
        userId: user.userId,
        description: 'Vinculada',
        amount: 10,
        type: 'expense',
        categoryId: cats.parentId,
        accountId: account.id,
        transactionDate: new Date('2026-05-01'),
        billingDate: new Date('2026-05-01'),
        status: 'confirmed',
      },
    });

    await prisma.account.delete({ where: { id: account.id } });

    const row = await prisma.transaction.findUnique({ where: { id: tx.id } });
    expect(row?.accountId).toBeNull();
  });
});

describe('Jornada: feature-gate de upload (ai_categorization)', () => {
  it('retorna 402 quando o plano nao tem ai_categorization', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/upload',
      headers: authHeader(user.token),
    });
    expect(res.statusCode).toBe(402);
    expect(res.json()).toMatchObject({ featureKey: 'ai_categorization' });
  });
});

function multipartCsv(boundary: string, filename: string, csv: string): string {
  return [
    `--${boundary}`,
    `Content-Disposition: form-data; name="file"; filename="${filename}"`,
    'Content-Type: text/csv',
    '',
    csv,
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

describe('Jornada: upload direto de extrato (bugs 5 e 9)', () => {
  it('envia o type do parser ao ai-service e grava a despesa como expense (bug 5)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, true);
    await stubAiCategorize(WIREMOCK_URL, [
      {
        description: 'Padaria Integracao',
        amount: 1250,
        date: '2026-09-10',
        type: 'expense',
        categoryId: cats.parentId,
        categoryName: 'Alimentacao',
        subCategoryId: cats.subId,
        subCategoryName: 'Restaurantes',
        confidence: 0.9,
      },
    ]);

    const boundary = 'upload-boundary-bug5';
    const res = await app.inject({
      method: 'POST',
      url: '/transactions/upload',
      headers: {
        ...authHeader(user.token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartCsv(boundary, 'extrato.csv', 'data;descricao;valor\n10/09/2026;Padaria Integracao;12,50\n'),
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().uploaded).toHaveLength(1);

    const calls = (await findWiremockRequests(WIREMOCK_URL, '/internal/categorize'))
      .filter((call) => call.request.bodyAsJson?.userId === user.userId);
    expect(calls).toHaveLength(1);
    expect(calls[0].request.bodyAsJson?.transactions).toEqual([
      { description: 'Padaria Integracao', amount: 1250, date: '2026-09-10', type: 'expense' },
    ]);

    const rows = await prisma.transaction.findMany({ where: { userId: user.userId } });
    expect(rows.map((row) => row.type)).toEqual(['expense']);
  });

  it('responde 403 sem consentimento de IA e nao chama o ai-service (bug 9)', async () => {
    await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    await stubAuthConsent(WIREMOCK_URL, user.userId, false);

    const boundary = 'upload-boundary-bug9';
    const res = await app.inject({
      method: 'POST',
      url: '/transactions/upload',
      headers: {
        ...authHeader(user.token),
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: multipartCsv(boundary, 'extrato.csv', `data;descricao;valor\n10/09/2026;Sem consentimento ${user.userId};12,50\n`),
    });

    expect(res.statusCode).toBe(403);
    expect(res.json()).toEqual({
      message: 'O processamento de dados por IA esta desativado nas suas configuracoes de privacidade.',
      code: 'AI_PROCESSING_DISABLED',
    });

    const categorizeCalls = (await findWiremockRequests(WIREMOCK_URL, '/internal/categorize'))
      .filter((call) => call.request.bodyAsJson?.userId === user.userId);
    const extractCalls = (await findWiremockRequests(WIREMOCK_URL, '/internal/extract'))
      .filter((call) => String(call.request.bodyAsJson?.text ?? '').includes(user.userId));
    expect(categorizeCalls).toHaveLength(0);
    expect(extractCalls).toHaveLength(0);

    expect(await prisma.importedFile.count({ where: { userId: user.userId } })).toBe(0);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });
});

describe('Jornada: aprendizado de categoria (regras do usuario)', () => {
  const ST = (userId: string) => ({ userId });

  async function seedRow(userId: string, description: string, over: Record<string, unknown> = {}) {
    const { merchantKey } = await import('../../lib/merchant-key');
    return prisma.transaction.create({
      data: { userId, description, amount: 10, type: 'expense', merchantKey: merchantKey(description), ...over },
    });
  }

  it('corrigir a categoria cria a regra, informa as semelhantes e "aplicar" so mexe no que o usuario nao definiu', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const target = await seedRow(user.userId, 'Padaria Aprendizado', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId, categorySource: 'ai', categoryConfidence: 0.3 });
    const similarAi = await seedRow(user.userId, 'PAG*Padaria Aprendizado 02/03', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId, categorySource: 'ai', categoryConfidence: 0.3 });
    const similarUser = await seedRow(user.userId, 'padaria aprendizado', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId, categorySource: 'user' });
    const other = await seedRow(user.userId, 'Outro Lugar Qualquer', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId });

    const put = await app.inject({
      method: 'PUT',
      url: `/transactions/${target.id}`,
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, subCategoryId: cats.subId },
    });
    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ similarCount: 1 });

    const edited = await prisma.transaction.findUnique({ where: { id: target.id } });
    expect(edited).toMatchObject({ categorySource: 'user', categoryId: cats.parentId });
    const rule = await prisma.categorizationRule.findFirst({ where: ST(user.userId) });
    expect(rule).toMatchObject({ merchantKey: 'padaria aprendizado', type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId });

    const apply = await app.inject({
      method: 'POST',
      url: `/transactions/${target.id}/apply-category-to-similar`,
      headers: authHeader(user.token),
    });
    expect(apply.statusCode).toBe(200);
    expect(apply.json()).toEqual({ updated: 1 });

    expect(await prisma.transaction.findUnique({ where: { id: similarAi.id } })).toMatchObject({
      categoryId: cats.parentId, categorySource: 'rule',
    });
    // Definida pelo proprio usuario e outro estabelecimento: intactas.
    expect((await prisma.transaction.findUnique({ where: { id: similarUser.id } }))?.categoryId).toBe(cats.outrosId);
    expect((await prisma.transaction.findUnique({ where: { id: other.id } }))?.categoryId).toBe(cats.outrosId);
  });

  it('plano sem ai_categorization nao aprende: sem regra e sem semelhantes', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures());
    const target = await seedRow(user.userId, 'Padaria Free', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId });

    const put = await app.inject({
      method: 'PUT',
      url: `/transactions/${target.id}`,
      headers: authHeader(user.token),
      payload: { categoryId: cats.parentId, subCategoryId: cats.subId },
    });

    expect(put.statusCode).toBe(200);
    expect(put.json()).toMatchObject({ similarCount: 0 });
    expect(await prisma.categorizationRule.count({ where: ST(user.userId) })).toBe(0);

    const apply = await app.inject({
      method: 'POST',
      url: `/transactions/${target.id}/apply-category-to-similar`,
      headers: authHeader(user.token),
    });
    expect(apply.statusCode).toBe(402);
  });

  it('aplicar as semelhantes nunca altera transacoes de outro usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const owner = makeUser(app);
    const stranger = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, owner.userId, proFeatures());

    const mine = await seedRow(owner.userId, 'Padaria Isolada', { categoryId: cats.parentId, subCategoryId: cats.subId, categorySource: 'user' });
    const theirs = await seedRow(stranger.userId, 'Padaria Isolada', { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId });

    const apply = await app.inject({
      method: 'POST',
      url: `/transactions/${mine.id}/apply-category-to-similar`,
      headers: authHeader(owner.token),
    });

    expect(apply.json()).toEqual({ updated: 0 });
    expect((await prisma.transaction.findUnique({ where: { id: theirs.id } }))?.categoryId).toBe(cats.outrosId);
  });

  it('filtro needs_review e needsReviewCount cobrem so sugestoes de IA com baixa confianca', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const base = { categoryId: cats.outrosId, subCategoryId: cats.outrosSubId };
    await seedRow(user.userId, 'Duvida Baixa', { ...base, categorySource: 'ai', categoryConfidence: 0.4 });
    await seedRow(user.userId, 'Certeza Alta', { ...base, categorySource: 'ai', categoryConfidence: 0.95 });
    await seedRow(user.userId, 'Escolha Do Usuario', { ...base, categorySource: 'user' });

    const list = await app.inject({ method: 'GET', url: '/transactions?needs_review=true', headers: authHeader(user.token) });
    expect(list.json().data.map((t: { description: string }) => t.description)).toEqual(['Duvida Baixa']);

    const summary = await app.inject({ method: 'GET', url: '/transactions/summary', headers: authHeader(user.token) });
    expect(summary.json().needsReviewCount).toBe(1);
  });
});

describe('Jornada: exportar transacoes em CSV', () => {
  async function seed(userId: string, parentId: string, extra: Array<Record<string, unknown>> = []) {
    await prisma.transaction.createMany({
      data: [
        {
          userId, description: 'Mercado', amount: 100, type: 'expense', categoryId: parentId,
          transactionDate: new Date('2026-05-05'), billingDate: new Date('2026-05-05'), status: 'confirmed',
        },
        {
          userId, description: 'Salario', amount: 5000.5, type: 'income', categoryId: parentId,
          transactionDate: new Date('2026-05-01'), billingDate: new Date('2026-05-01'), status: 'confirmed',
        },
        {
          userId, description: 'Aluguel junho', amount: 900, type: 'expense', categoryId: parentId,
          transactionDate: new Date('2026-06-02'), billingDate: new Date('2026-06-02'), status: 'pending',
        },
        ...extra,
      ] as never,
    });
  }

  it('baixa um CSV pronto para o Excel, com cabecalho de download', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seed(user.userId, cats.parentId);

    const res = await app.inject({ method: 'GET', url: '/transactions/export', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="finwise-transacoes-\d{4}-\d{2}-\d{2}\.csv"$/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-export-truncated']).toBe('false');
    expect(res.body.startsWith('﻿')).toBe(true);
    const lines = res.body.slice(1).split('\r\n').filter(Boolean);
    expect(lines).toHaveLength(4); // cabecalho + 3
    expect(lines[0]).toBe('Data;Competência;Descrição;Categoria;Subcategoria;Conta;Tipo;Valor;Status;Parcela;Mês da fatura');
    // Mais recente primeiro; despesa negativa; receita positiva; decimal com virgula.
    expect(lines[1]).toBe('02/06/2026;02/06/2026;Aluguel junho;Alimentacao;;;Despesa;-900,00;Pendente;;');
    expect(lines[2]).toBe('05/05/2026;05/05/2026;Mercado;Alimentacao;;;Despesa;-100,00;Confirmada;;');
    expect(lines[3]).toBe('01/05/2026;01/05/2026;Salario;Alimentacao;;;Receita;5000,50;Confirmada;;');
  });

  it('respeita os filtros da listagem e ignora a paginacao', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seed(user.userId, cats.parentId);

    const may = await app.inject({
      method: 'GET', url: '/transactions/export?year=2026&month=5&page=2&limit=1', headers: authHeader(user.token),
    });
    const mayLines = may.body.slice(1).split('\r\n').filter(Boolean);
    expect(mayLines).toHaveLength(3); // cabecalho + Mercado + Salario (page/limit nao cortam)

    const incomes = await app.inject({ method: 'GET', url: '/transactions/export?type=income', headers: authHeader(user.token) });
    expect(incomes.body).toContain('Salario');
    expect(incomes.body).not.toContain('Mercado');

    const search = await app.inject({ method: 'GET', url: '/transactions/export?search=alug', headers: authHeader(user.token) });
    expect(search.body).toContain('Aluguel junho');
    expect(search.body).not.toContain('Salario');
  });

  it('nunca inclui transacoes de outro usuario', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const other = makeUser(app);
    await seed(user.userId, cats.parentId);
    await seed(other.userId, cats.parentId, [
      {
        userId: other.userId, description: 'Segredo do outro', amount: 1, type: 'expense', categoryId: cats.parentId,
        transactionDate: new Date('2026-05-09'), billingDate: new Date('2026-05-09'), status: 'confirmed',
      },
    ]);

    const res = await app.inject({ method: 'GET', url: '/transactions/export', headers: authHeader(user.token) });

    expect(res.body).not.toContain('Segredo do outro');
    expect(res.body.slice(1).split('\r\n').filter(Boolean)).toHaveLength(4);
  });

  it('neutraliza descricao que parece formula (injecao de CSV)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await seed(user.userId, cats.parentId, [
      {
        userId: user.userId, description: '=HYPERLINK("http://mal.example";"clique")', amount: 5, type: 'expense',
        categoryId: cats.parentId, transactionDate: new Date('2026-06-03'), billingDate: new Date('2026-06-03'), status: 'confirmed',
      },
    ]);

    const res = await app.inject({ method: 'GET', url: '/transactions/export', headers: authHeader(user.token) });

    expect(res.body).toContain(`"'=HYPERLINK(""http://mal.example"";""clique"")"`);
    expect(res.body).not.toMatch(/;=HYPERLINK/);
  });

  it('funciona no plano gratuito (portabilidade nao e recurso pago)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, freeFeatures(), 'FREE');
    await seed(user.userId, cats.parentId);

    const res = await app.inject({ method: 'GET', url: '/transactions/export', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
  });

  it('exige autenticacao e rejeita filtros invalidos', async () => {
    const user = makeUser(app);

    expect((await app.inject({ method: 'GET', url: '/transactions/export' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/transactions/export?month=13', headers: authHeader(user.token) })).statusCode).toBe(400);
  });
});

describe('Jornada: validacao de lancamentos e categorias (TX-03, TX-05, TX-08, IMP-08)', () => {
  const post = (token: string, payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/transactions', headers: authHeader(token), payload });

  it('subcategoria de outra raiz ou categoria inexistente devolve 400 em vez de gravar sem categoria (TX-03)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());

    const otherRoot = await post(user.token, txPayload(cats.parentId, { subCategoryId: cats.outrosSubId }));
    const unknown = await post(user.token, txPayload('00000000-0000-4000-8000-000000000001'));

    expect(otherRoot.statusCode).toBe(400);
    expect(unknown.statusCode).toBe(400);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });

  it('editar so a descricao de uma linha importada mantem o billingDate da fatura (TX-05)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const account = await prisma.account.create({
      data: { userId: user.userId, name: 'Cartao', type: 'credit_card', source: 'manual' },
    });
    const row = await prisma.transaction.create({
      data: {
        userId: user.userId, description: 'Compra', amount: 10, type: 'expense', categoryId: cats.parentId,
        accountId: account.id, transactionDate: new Date('2026-10-20'), billingDate: new Date('2026-11-01'), status: 'confirmed',
      },
    });

    const res = await app.inject({
      method: 'PUT',
      url: `/transactions/${row.id}`,
      headers: authHeader(user.token),
      payload: { description: 'Compra corrigida', transactionDate: '2026-10-20', accountId: account.id },
    });

    expect(res.statusCode).toBe(200);
    const after = await prisma.transaction.findUnique({ where: { id: row.id } });
    expect(after?.billingDate.toISOString().slice(0, 10)).toBe('2026-11-01');
  });

  it('descricao so com espacos ou gigante da 400, e % na busca nao casa com tudo (TX-08)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    expect((await post(user.token, txPayload(cats.parentId, { description: '   ' }))).statusCode).toBe(400);
    expect((await post(user.token, txPayload(cats.parentId, { description: 'x'.repeat(20000) }))).statusCode).toBe(400);
    expect((await post(user.token, txPayload(cats.parentId, { description: 'Mercado' }))).statusCode).toBe(201);

    const res = await app.inject({ method: 'GET', url: '/transactions?search=%25', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    expect(res.json().data).toHaveLength(0);
  });

  it('bulk com importedFileId de outro usuario devolve 400 (IMP-08)', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    const other = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const foreignFile = await prisma.importedFile.create({
      data: { userId: other.userId, fileName: 'alheio.pdf', totalAmount: 0, transactionsCount: 0, status: 'completed' },
    });

    const res = await app.inject({
      method: 'POST',
      url: '/transactions/bulk',
      headers: authHeader(user.token),
      payload: {
        importedFileId: foreignFile.id,
        transactions: [{
          description: 'Importada', amount: 20, type: 'expense', categoryId: cats.parentId,
          subCategoryId: cats.subId, transactionDate: '2026-05-10',
        }],
      },
    });

    expect(res.statusCode).toBe(400);
    expect(await prisma.transaction.count({ where: { userId: user.userId } })).toBe(0);
  });
});

describe('Jornada: mes da fatura gravado no cartao com ciclo', () => {
  async function setup() {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);
    const account = async (payload: Record<string, unknown>) => {
      const res = await app.inject({ method: 'POST', url: '/accounts', headers: authHeader(user.token), payload: { institutionId, ...payload } });
      expect(res.statusCode).toBe(201);
      return res.json().id as string;
    };
    const send = async (method: 'POST' | 'PUT', url: string, payload: Record<string, unknown>) => {
      const res = await app.inject({ method, url, headers: authHeader(user.token), payload });
      expect([200, 201]).toContain(res.statusCode);
      return res.json();
    };
    return { cats, user, account, send };
  }

  const card = { name: 'Roxinho', type: 'credit_card', creditLimit: 5000 };
  const day = (date: Date | null) => date?.toISOString().slice(0, 10) ?? null;
  const stored = async (id: string) => {
    const row = await prisma.transaction.findUniqueOrThrow({ where: { id } });
    return [day(row.transactionDate), day(row.billingMonth), day(row.billingDate)];
  };

  it('grava o mesmo mes com ou sem billingDate repetido, e recalcula ao mudar data ou conta', async () => {
    const { cats, account, send } = await setup();
    const accountId = await account({ ...card, closingDay: 25, dueDay: 5 });
    const semCiclo = await account({ ...card, name: 'Sem ciclo' });
    const corrente = await account({ name: 'Corrente', type: 'checking' });
    const create = (overrides: Record<string, unknown>) =>
      send('POST', '/transactions', txPayload(cats.parentId, { transactionDate: '2026-11-29', accountId, ...overrides }));

    const semData = await create({});
    const comData = await create({ billingDate: '2026-11-29' });
    const estorno = await create({ type: 'income', transactionDate: '2026-12-02' });
    const antigo = await create({ accountId: semCiclo });

    expect(semData.billingMonth).toBe('2027-01-01T00:00:00.000Z');
    expect(await stored(semData.id)).toEqual(['2026-11-29', '2027-01-01', '2027-01-05']);
    expect(await stored(comData.id)).toEqual(['2026-11-29', '2027-01-01', '2027-01-05']);
    expect(await stored(estorno.id)).toEqual(['2026-12-02', '2027-01-01', '2027-01-05']);
    expect(await stored(antigo.id)).toEqual(['2026-11-29', null, '2026-11-29']);

    await send('PUT', `/transactions/${semData.id}`, { transactionDate: '2026-11-24' });
    expect(await stored(semData.id)).toEqual(['2026-11-24', '2026-12-01', '2026-12-05']);

    await send('PUT', `/transactions/${semData.id}`, { accountId: corrente });
    expect(await stored(semData.id)).toEqual(['2026-11-24', null, '2026-11-24']);

    await send('PUT', `/transactions/${semData.id}`, { accountId });
    expect(await stored(semData.id)).toEqual(['2026-11-24', '2026-12-01', '2026-12-05']);
  });

  it('o mes ajustado a mao resiste a edicao e ao ciclo novo, aparece no mes escolhido e volta ao automatico', async () => {
    const { cats, user, account, send } = await setup();
    const accountId = await account({ ...card, closingDay: 25, dueDay: 5 });
    const tx = await send('POST', '/transactions', txPayload(cats.parentId, { transactionDate: '2026-11-29', accountId }));
    const automatic = await stored(tx.id);
    const idsOf = async (month: number, year = 2026) => {
      const res = await app.inject({ method: 'GET', url: `/transactions?month=${month}&year=${year}`, headers: authHeader(user.token) });
      return res.json().data.map((row: { id: string }) => row.id);
    };

    await send('PUT', `/transactions/${tx.id}`, { billingMonth: '2026-10' });
    await send('PUT', `/transactions/${tx.id}`, { transactionDate: '2026-11-28', description: 'Editada' });
    await send('PUT', `/accounts/${accountId}`, { closingDay: 10, dueDay: 17 });

    expect((await stored(tx.id))[1]).toBe('2026-10-01');
    expect(await idsOf(10)).toEqual([tx.id]);
    expect(await idsOf(1, 2027)).toEqual([]);

    // Com o ciclo novo (10/17) o automatico e o de uma compra igual lancada agora, nao o do ciclo antigo.
    await send('PUT', `/transactions/${tx.id}`, { billingMonth: null });
    expect(await stored(tx.id)).toEqual(['2026-11-28', '2026-12-01', '2026-12-17']);

    await send('PUT', `/accounts/${accountId}`, { closingDay: 25, dueDay: 5 });
    await send('PUT', `/transactions/${tx.id}`, { transactionDate: '2026-11-29' });
    expect(await stored(tx.id)).toEqual(automatic);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: tx.id } })).billingMonthLockedAt).toBeNull();
  });

  it('em lote, o vencimento informado vale como mes e o repetido e calculado', async () => {
    const { cats, account, send } = await setup();
    const accountId = await account({ ...card, closingDay: 25, dueDay: 5 });
    const line = (description: string, overrides: Record<string, unknown>) => ({
      description, amount: 10, type: 'expense', categoryId: cats.parentId, subCategoryId: cats.subId, accountId, transactionDate: '2026-11-29', ...overrides,
    });

    await send('POST', '/transactions/bulk', {
      transactions: [
        line('informado', { billingDate: '2027-02-01' }),
        line('repetido', { billingDate: '2026-11-29' }),
        line('ausente', { transactionDate: '2026-12-28' }),
      ],
    });

    const rows = await prisma.transaction.findMany({ where: { accountId } });
    expect(Object.fromEntries(rows.map((row) => [row.description, [day(row.billingMonth), day(row.billingDate)]]))).toEqual({
      informado: ['2027-02-01', '2027-02-01'],
      repetido: ['2027-01-01', '2027-01-05'],
      ausente: ['2027-02-01', '2027-02-05'],
    });
  });
});

describe('Jornada: lista, resumo, CSV e estatisticas pelo mes da fatura', () => {
  it('a compra de 29/11 sai de novembro e entra em janeiro; view=purchase e view=invoice seguem as suas datas', async () => {
    const cats = await seedSystemCategories(prisma);
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const institutionId = await createInstitution(app, user.token);
    const headers = authHeader(user.token);
    const post = async (url: string, payload: Record<string, unknown>) => {
      const res = await app.inject({ method: 'POST', url, headers, payload });
      expect(res.statusCode).toBe(201);
      return res.json();
    };
    const get = async (url: string) => {
      const res = await app.inject({ method: 'GET', url, headers });
      expect(res.statusCode).toBe(200);
      return res;
    };
    const card = { institutionId, type: 'credit_card', creditLimit: 5000 };
    const comCiclo = await post('/accounts', { ...card, name: 'Roxinho', closingDay: 25, dueDay: 5 });
    const semCiclo = await post('/accounts', { ...card, name: 'Sem ciclo' });
    const create = (description: string, accountId: string, amount: number) =>
      post('/transactions', txPayload(cats.parentId, { description, accountId, amount, transactionDate: '2026-11-29' }));
    await create('Fone de ouvido', comCiclo.id, 300);
    await create('Padaria', semCiclo.id, 20);

    const look = async (query: string) => {
      const list = (await get(`/transactions?${query}`)).json();
      const summary = (await get(`/transactions/summary?${query}`)).json();
      const csv = (await get(`/transactions/export?${query}`)).body;
      return {
        list: list.data.map((row: { description: string }) => row.description).sort(),
        total: summary.totalExpenses,
        csv: ['Fone de ouvido', 'Padaria'].filter((description) => csv.includes(description)),
        rows: list.data as Array<{ description: string; invoiceDueDate: string | null }>,
        csvText: csv,
      };
    };

    const november = await look('month=11&year=2026');
    expect([november.list, november.total, november.csv]).toEqual([['Padaria'], 20, ['Padaria']]);
    expect(november.rows[0].invoiceDueDate).toBeNull();

    const january = await look('month=1&year=2027');
    expect([january.list, january.total, january.csv]).toEqual([['Fone de ouvido'], 300, ['Fone de ouvido']]);
    expect(january.rows[0].invoiceDueDate).toBe('2027-01-05T00:00:00.000Z');
    expect(january.csvText).toContain(';01/2027');

    const purchase = await look('month=11&year=2026&view=purchase');
    expect([purchase.list, purchase.total]).toEqual([['Fone de ouvido', 'Padaria'], 320]);

    const invoice = await look('month=1&year=2027&view=invoice');
    expect([invoice.list, invoice.total]).toEqual([['Fone de ouvido'], 300]);

    const stats = async (month: number, year: number) => (await get(`/transactions/stats?month=${month}&year=${year}`)).json().expenses_cents;
    expect([await stats(11, 2026), await stats(1, 2027)]).toEqual([2000, 30000]);
  });
});
