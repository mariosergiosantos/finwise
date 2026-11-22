jest.mock('../../lib/prisma', () => ({
  prisma: {
    category: { findMany: jest.fn() },
    account: { findMany: jest.fn() },
    userCategoryVisibility: { findMany: jest.fn() },
    transaction: { findMany: jest.fn(), groupBy: jest.fn() },
  },
}));
jest.mock('../accounts/account.service', () => ({ accountService: { getSummary: jest.fn() } }));
jest.mock('../analytics/analytics.service', () => ({ AnalyticsService: jest.fn() }));
jest.mock('../goals/goal.service', () => ({ GoalService: jest.fn() }));
jest.mock('../recurring/recurring.service', () => ({ RecurringService: jest.fn() }));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { AiToolsService, MAX_AGGREGATE_ROWS, aiText, aiToolsService, normalizeName } from './ai-tools.service';

const db = prisma as unknown as {
  category: { findMany: jest.Mock };
  account: { findMany: jest.Mock };
  userCategoryVisibility: { findMany: jest.Mock };
  transaction: { findMany: jest.Mock; groupBy: jest.Mock };
};

const deps = {
  accounts: { getSummary: jest.fn() },
  analytics: { getBudgetVariance: jest.fn() },
  goals: { list: jest.fn(), getSummary: jest.fn() },
  recurring: { list: jest.fn() },
  now: () => new Date(Date.UTC(2026, 10, 15)),
};
const service = new AiToolsService(deps as never);

const self: DataScope = { requesterId: 'me', mode: 'self', sharedOwnerIds: [], includeOwn: true };
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner', 'kid'], includeOwn: true };

const row = (over: Record<string, unknown> = {}) => ({
  userId: 'me',
  type: 'expense',
  amount: '10.00',
  transactionDate: new Date('2026-11-05T00:00:00Z'),
  merchantKey: 'mercado',
  description: 'Mercado Central',
  category: { name: 'Alimentação' },
  subCategory: { name: 'Mercado' },
  account: { name: 'Nubank' },
  ...over,
});

const aggregateArgs = (over: Record<string, unknown> = {}) =>
  ({ period: 'current_month', groupBy: 'category', topN: 10, compareWithPreviousPeriod: false, ...over }) as never;
const searchArgs = (over: Record<string, unknown> = {}) => ({ period: 'current_month', sortBy: 'date_desc', limit: 10, ...over }) as never;

beforeEach(() => {
  jest.resetAllMocks();
  deps.now = () => new Date(Date.UTC(2026, 10, 15));
});

describe('helpers', () => {
  it('normalizeName remove acento e caixa', () => {
    expect(normalizeName('  Alimentação ')).toBe('alimentacao');
  });

  it('aiText mascara dados pessoais, remove controles e trunca', () => {
    expect(aiText('PIX João 123.456.789-09 joao@mail.com')).toBe('PIX João [CPF] [EMAIL]');
    expect(aiText('linha1\nlinha2\t\u0007x')).toBe('linha1 linha2 x');
    expect(aiText('a'.repeat(80))).toHaveLength(60);
    expect(aiText('a'.repeat(80)).endsWith('…')).toBe(true);
    expect(aiText(null)).toBe('');
  });

  it('o singleton é criado com as dependências reais (mockadas aqui)', () => {
    expect(aiToolsService).toBeInstanceOf(AiToolsService);
    expect(new AiToolsService()).toBeInstanceOf(AiToolsService);
  });
});

describe('searchTransactions', () => {
  const grouped = [
    { type: 'expense', _sum: { amount: '150.10' }, _count: { _all: 2 } },
    { type: 'income', _sum: { amount: null }, _count: { _all: 1 } },
  ];

  it('escapa % e _ do texto da busca (nao viram curinga do LIKE)', async () => {
    db.transaction.findMany.mockResolvedValue([]);
    db.transaction.groupBy.mockResolvedValue([]);

    await service.searchTransactions(self, searchArgs({ text: '100%_a' }));

    const { where } = db.transaction.findMany.mock.calls[0][0];
    expect(where.AND).toEqual(
      expect.arrayContaining([{ description: { contains: '100\\%\\_a', mode: 'insensitive' } }]),
    );
  });

  it('filtra pelo escopo, devolve totais do filtro completo e sanitiza descrições', async () => {
    db.transaction.findMany.mockResolvedValue([
      {
        userId: 'me',
        description: 'PIX 123.456.789-09',
        amount: '90.10',
        type: 'expense',
        transactionDate: new Date('2026-11-03T00:00:00Z'),
        installmentNumber: 2,
        installmentsTotal: 6,
        category: { name: 'Lazer' },
        subCategory: null,
        account: null,
      },
    ]);
    db.transaction.groupBy.mockResolvedValue(grouped);

    const result = await service.searchTransactions(self, searchArgs({ text: 'pix', minAmount: 5, maxAmount: 100, type: 'expense' }));

    const { where } = db.transaction.findMany.mock.calls[0][0];
    expect(where.AND).toEqual(
      expect.arrayContaining([
        { userId: 'me' },
        { excludedFromTotals: false },
        { type: 'expense' },
        { description: { contains: 'pix', mode: 'insensitive' } },
        { amount: { gte: 5, lte: 100 } },
      ]),
    );
    expect(result).toMatchObject({
      scopeMode: 'self',
      period: { from: '2026-11-01', to: '2026-11-30' },
      totalCount: 3,
      totals: { expenses: 150.1, income: 0 },
      returned: 1,
      truncated: true,
    });
    expect(result.transactions[0]).toEqual({
      date: '2026-11-03',
      description: 'PIX [CPF]',
      amount: 90.1,
      type: 'expense',
      category: 'Lazer',
      subcategory: null,
      account: null,
      installment: '2/6',
    });
    expect(result.transactions[0]).not.toHaveProperty('owner');
  });

  it('resolve categoria e conta por nome (sem acento) e usa só nomes na resposta', async () => {
    db.category.findMany.mockResolvedValue([
      { id: 'c1', name: 'Alimentação' },
      { id: 'c2', name: 'Alimentação' },
      { id: 'c3', name: 'Transporte' },
    ]);
    db.account.findMany.mockResolvedValue([{ id: 'a1', name: 'Nubank' }]);
    db.transaction.findMany.mockResolvedValue([]);
    db.transaction.groupBy.mockResolvedValue([]);

    const result = await service.searchTransactions(self, searchArgs({ category: 'alimentacao', account: 'nu', sortBy: 'amount_desc' }));

    const call = db.transaction.findMany.mock.calls[0][0];
    expect(call.where.AND).toEqual(
      expect.arrayContaining([
        { OR: [{ categoryId: { in: ['c1', 'c2'] } }, { subCategoryId: { in: ['c1', 'c2'] } }] },
        { accountId: { in: ['a1'] } },
      ]),
    );
    expect(call.orderBy).toEqual([{ amount: 'desc' }, { transactionDate: 'desc' }]);
    expect(result.filters).toEqual({ category: ['Alimentação'], account: ['Nubank'] });
    expect(result.warnings).toEqual([]);
    expect(result.truncated).toBe(false);
  });

  it('avisa quando categoria/conta não existem e não vaza escopo na busca por nome', async () => {
    db.category.findMany.mockResolvedValue([{ id: 'c1', name: 'Lazer' }]);
    db.account.findMany.mockResolvedValue([]);
    db.transaction.findMany.mockResolvedValue([]);
    db.transaction.groupBy.mockResolvedValue([]);

    const result = await service.searchTransactions(family, searchArgs({ category: 'xyz', account: 'foo', sortBy: 'amount_asc' }));

    expect(result.warnings).toHaveLength(2);
    expect(result.warnings[0]).toContain('Categoria "xyz" não encontrada');
    expect(result.warnings[1]).toContain('Conta "foo" não encontrada');
    expect(db.category.findMany.mock.calls[0][0].where).toEqual({ OR: [{ isSystem: true }, { userId: { in: ['me', 'partner', 'kid'] } }] });
    expect(db.transaction.findMany.mock.calls[0][0].orderBy).toEqual([{ amount: 'asc' }, { transactionDate: 'desc' }]);
    // contas seguem o filtro de compartilhamento da visão familiar
    expect(db.account.findMany.mock.calls[0][0].where).toEqual({
      OR: [{ userId: 'me' }, { userId: { in: ['partner', 'kid'] }, sharedWithFamily: true }],
    });
  });

  it('na visão familiar rotula o dono de cada item', async () => {
    const base = { description: 'x', amount: '1', type: 'expense', transactionDate: new Date('2026-11-01T00:00:00Z'), installmentNumber: null, installmentsTotal: null, category: null, subCategory: null, account: null };
    db.transaction.findMany.mockResolvedValue([
      { ...base, userId: 'me' },
      { ...base, userId: 'kid' },
      { ...base, userId: 'stranger' },
    ]);
    db.transaction.groupBy.mockResolvedValue([]);

    const result = await service.searchTransactions(family, searchArgs());

    expect(result.scopeMode).toBe('family');
    expect(result.transactions.map((item) => item.owner)).toEqual(['você', 'membro 2', 'membro']);
    expect(db.transaction.findMany.mock.calls[0][0].where.AND[0]).toEqual({
      OR: [{ userId: 'me' }, { userId: { in: ['partner', 'kid'] }, account: { sharedWithFamily: true } }],
    });
  });

  it('propaga erro de período inválido', async () => {
    await expect(service.searchTransactions(self, searchArgs({ period: 'custom' }))).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('aggregateTransactions', () => {
  it('agrupa por categoria em centavos, ordena e calcula percentuais', async () => {
    db.transaction.findMany.mockResolvedValue([
      row({ amount: '0.10' }),
      row({ amount: '0.20' }),
      row({ category: { name: 'Lazer' }, amount: '30.00' }),
      row({ category: null, amount: '10.00' }),
      row({ type: 'income', category: { name: 'Salário' }, amount: '1000.00' }),
    ]);

    const result = await service.aggregateTransactions(self, aggregateArgs());

    expect(result.totals).toEqual({ income: 1000, expenses: 40.3, net: 959.7, count: 5 });
    expect(result.groups.map((group) => group.name)).toEqual(['Lazer', 'Sem categoria', 'Alimentação', 'Salário']);
    expect(result.groups[0]).toMatchObject({ name: 'Lazer', expenses: 30, count: 1, percentOfTotal: 74.4 });
    // 0.10 + 0.20 não acumula erro de ponto flutuante
    expect(result.groups[2]).toMatchObject({ name: 'Alimentação', expenses: 0.3 });
    expect(result.measure).toBe('expenses');
    expect(result.truncated).toBe(false);
    expect(result.groups[0]).not.toHaveProperty('previousTotal');
  });

  it('com type=income a medida é a receita', async () => {
    db.transaction.findMany.mockResolvedValue([row({ type: 'income', amount: '300' }), row({ type: 'income', category: { name: 'Extra' }, amount: '100' })]);

    const result = await service.aggregateTransactions(self, aggregateArgs({ type: 'income' }));

    expect(result.measure).toBe('income');
    expect(result.groups[0]).toMatchObject({ name: 'Alimentação', income: 300, percentOfTotal: 75 });
  });

  it('percentOfTotal é 0 quando não há valor na medida', async () => {
    db.transaction.findMany.mockResolvedValue([row({ type: 'income', amount: '10' })]);
    const result = await service.aggregateTransactions(self, aggregateArgs());
    expect(result.groups[0].percentOfTotal).toBe(0);
  });

  it('corta no topN e junta o resto em "Outros"', async () => {
    db.transaction.findMany.mockResolvedValue([
      row({ category: { name: 'A' }, amount: '50' }),
      row({ category: { name: 'B' }, amount: '30' }),
      row({ category: { name: 'C' }, amount: '15' }),
      row({ type: 'income', category: { name: 'D' }, amount: '5' }),
    ]);

    const result = await service.aggregateTransactions(self, aggregateArgs({ topN: 1 }));

    expect(result.groups.map((group) => group.name)).toEqual(['A', 'Outros (3 itens)']);
    expect(result.groups[1]).toMatchObject({ expenses: 45, income: 5, count: 3 });
  });

  it('agrupa por mês em ordem cronológica, sem topN nem comparação por grupo', async () => {
    db.transaction.findMany
      .mockResolvedValueOnce([
        row({ transactionDate: new Date('2026-11-02T00:00:00Z'), amount: '20' }),
        row({ transactionDate: new Date('2026-09-02T00:00:00Z'), amount: '10' }),
      ])
      .mockResolvedValueOnce([row({ transactionDate: new Date('2026-06-02T00:00:00Z'), amount: '5' })]);

    const result = await service.aggregateTransactions(self, aggregateArgs({ groupBy: 'month', period: 'last_3_months', topN: 1, compareWithPreviousPeriod: true }));

    expect(result.groups.map((group) => group.name)).toEqual(['2026-09', '2026-11']);
    expect(result.groups[0]).not.toHaveProperty('deltaAmount');
    expect(result.previousPeriod).toMatchObject({ from: '2026-06-01', to: '2026-08-31', expenses: 5, expensesDeltaPercent: 500 });
  });

  it('compara com o período anterior por grupo (delta nulo quando antes era zero)', async () => {
    db.transaction.findMany
      .mockResolvedValueOnce([row({ category: { name: 'A' }, amount: '150' }), row({ category: { name: 'B' }, amount: '20' }), row({ category: { name: 'C' }, amount: '5' })])
      .mockResolvedValueOnce([row({ category: { name: 'A' }, amount: '100' }), row({ category: { name: 'C' }, amount: '8' }), row({ type: 'income', amount: '50' })]);

    const result = await service.aggregateTransactions(self, aggregateArgs({ compareWithPreviousPeriod: true, topN: 2 }));

    expect(result.groups[0]).toMatchObject({ name: 'A', previousTotal: 100, deltaAmount: 50, deltaPercent: 50 });
    expect(result.groups[1]).toMatchObject({ name: 'B', previousTotal: 0, deltaAmount: 20, deltaPercent: null });
    // "Outros" soma o anterior do que ficou de fora (C: 8)
    expect(result.groups[2]).toMatchObject({ name: 'Outros (1 itens)', previousTotal: 8, deltaAmount: -3, deltaPercent: -37.5 });
    expect(result.previousPeriod).toMatchObject({ from: '2026-10-01', to: '2026-10-31', income: 50, incomeDeltaPercent: -100 });
    expect(db.transaction.findMany).toHaveBeenCalledTimes(2);
  });

  it('agrupa por subcategoria, conta, estabelecimento e dono', async () => {
    const rows = [row({ subCategory: null, merchantKey: null, description: 'Padaria 123.456.789-09' }), row({ userId: 'partner', category: null, subCategory: null, account: null, merchantKey: null, description: '' })];

    db.transaction.findMany.mockResolvedValue(rows);
    expect((await service.aggregateTransactions(family, aggregateArgs({ groupBy: 'subcategory' }))).groups.map((g) => g.name).sort()).toEqual([
      'Alimentação / Sem subcategoria',
      'Sem categoria / Sem subcategoria',
    ]);

    db.transaction.findMany.mockResolvedValue(rows);
    expect((await service.aggregateTransactions(family, aggregateArgs({ groupBy: 'account' }))).groups.map((g) => g.name).sort()).toEqual(['Nubank', 'Sem conta']);

    db.transaction.findMany.mockResolvedValue(rows);
    expect((await service.aggregateTransactions(family, aggregateArgs({ groupBy: 'merchant' }))).groups.map((g) => g.name).sort()).toEqual([
      'Padaria [CPF]',
      'Sem descrição',
    ]);

    db.transaction.findMany.mockResolvedValue([row({ merchantKey: null, description: '' })]);
    expect((await service.aggregateTransactions(self, aggregateArgs({ groupBy: 'merchant' }))).groups[0].name).toBe('Sem descrição');

    db.transaction.findMany.mockResolvedValue(rows);
    expect((await service.aggregateTransactions(family, aggregateArgs({ groupBy: 'owner' }))).groups.map((g) => g.name).sort()).toEqual(['membro 1', 'você']);

    db.transaction.findMany.mockResolvedValue(rows);
    expect((await service.aggregateTransactions(self, aggregateArgs({ groupBy: 'owner' }))).groups.map((g) => g.name)).toEqual(['você']);
  });

  it('marca truncated quando passa do teto de linhas', async () => {
    db.transaction.findMany.mockResolvedValue(Array.from({ length: MAX_AGGREGATE_ROWS + 1 }, () => row({ amount: '1' })));

    const result = await service.aggregateTransactions(self, aggregateArgs());

    expect(result.truncated).toBe(true);
    expect(result.totals.count).toBe(MAX_AGGREGATE_ROWS);
    expect(db.transaction.findMany.mock.calls[0][0].take).toBe(MAX_AGGREGATE_ROWS + 1);
  });
});

describe('overview', () => {
  it('compõe gasto, orçamentos, metas e saldos', async () => {
    db.transaction.findMany.mockResolvedValue([row({ category: { name: 'Lazer' }, amount: '200' }), row({ type: 'income', category: { name: 'Salário' }, amount: '1000' })]);
    deps.analytics.getBudgetVariance.mockResolvedValue([
      { category: 'Lazer', budgetLimit: 100, actualSpent: 200, isOverBudget: true },
      { category: 'Mercado', budgetLimit: 500, actualSpent: 10, isOverBudget: false },
    ]);
    deps.goals.getSummary.mockResolvedValue({ activeCount: 2, completedCount: 1, totalCurrentAmount: 300, totalTargetAmount: 900 });
    deps.accounts.getSummary.mockResolvedValue({ totalBalance: 5000, creditCardDebt: 250 });

    const result = await service.overview(self, { period: 'current_month' } as never);

    expect(deps.analytics.getBudgetVariance).toHaveBeenCalledWith(self, 11, 2026);
    expect(result.totals).toEqual({ income: 1000, expenses: 200, net: 800, savingsRatePercent: 80 });
    expect(result.topExpenseCategories).toEqual([{ name: 'Lazer', total: 200, percentOfTotal: 100 }]);
    expect(result.budgets).toEqual({ month: '2026-11', count: 2, overBudget: [{ category: 'Lazer', limit: 100, spent: 200 }] });
    expect(result.goals).toEqual({ active: 2, completed: 1, totalCurrentAmount: 300, totalTargetAmount: 900 });
    expect(result.balances).toEqual({ totalBalance: 5000, creditCardDebt: 250 });
  });

  it('sem receita a taxa de poupança é nula', async () => {
    db.transaction.findMany.mockResolvedValue([row({ amount: '50' })]);
    deps.analytics.getBudgetVariance.mockResolvedValue([]);
    deps.goals.getSummary.mockResolvedValue({ activeCount: 0, completedCount: 0, totalCurrentAmount: 0, totalTargetAmount: 0 });
    deps.accounts.getSummary.mockResolvedValue({ totalBalance: 0, creditCardDebt: 0 });

    const result = await service.overview(self, { period: 'current_month' } as never);
    expect(result.totals.savingsRatePercent).toBeNull();
  });
});

describe('categories', () => {
  const all = [
    { id: 'p1', name: 'Alimentação', parentId: null, transactionType: 'expense' },
    { id: 'p2', name: 'Salário', parentId: null, transactionType: 'income' },
    { id: 'p3', name: 'Outros', parentId: null, transactionType: null },
    { id: 'p4', name: 'Oculta', parentId: null, transactionType: 'expense' },
    { id: 's1', name: 'Mercado', parentId: 'p1', transactionType: 'expense' },
    { id: 's2', name: 'Restaurante', parentId: 'p1', transactionType: 'expense' },
  ];

  it('monta a árvore sem as categorias ocultas, filtrando por tipo', async () => {
    db.category.findMany.mockResolvedValue(all);
    db.userCategoryVisibility.findMany.mockResolvedValue([{ categoryId: 'p4' }, { categoryId: 's2' }]);

    const result = await service.categories(family, { kind: 'expense' } as never);

    expect(db.category.findMany.mock.calls[0][0].where).toEqual({ OR: [{ isSystem: true }, { userId: 'me' }] });
    expect(result.categories).toEqual([
      { name: 'Alimentação', kind: 'expense', subcategories: ['Mercado'] },
      { name: 'Outros', kind: 'both', subcategories: [] },
    ]);
  });

  it('sem filtro de tipo devolve todas as visíveis', async () => {
    db.category.findMany.mockResolvedValue(all);
    db.userCategoryVisibility.findMany.mockResolvedValue([]);

    const result = await service.categories(self, {} as never);
    expect(result.categories.map((category) => category.name)).toEqual(['Alimentação', 'Salário', 'Outros', 'Oculta']);
  });
});

describe('budgets', () => {
  it('usa o mês atual por padrão e calcula os totais', async () => {
    deps.analytics.getBudgetVariance.mockResolvedValue([
      { category: 'Mercado', budgetLimit: 500.1, actualSpent: 120.2, remaining: 379.9, variancePercentage: 24.04, isOverBudget: false },
      { category: 'Lazer', budgetLimit: 100, actualSpent: 130, remaining: -30, variancePercentage: 130, isOverBudget: true },
    ]);

    const result = await service.budgets(self, {} as never);

    expect(deps.analytics.getBudgetVariance).toHaveBeenCalledWith(self, 11, 2026);
    expect(result.month).toBe('2026-11');
    expect(result.totals).toEqual({ limit: 600.1, spent: 250.2, remaining: 349.9 });
    expect(result.budgets[0]).toEqual({ category: 'Mercado', limit: 500.1, spent: 120.2, remaining: 379.9, percentUsed: 24, overBudget: false });
  });

  it('respeita mês e ano informados', async () => {
    deps.analytics.getBudgetVariance.mockResolvedValue([]);
    const result = await service.budgets(self, { month: 3, year: 2025 } as never);
    expect(deps.analytics.getBudgetVariance).toHaveBeenCalledWith(self, 3, 2025);
    expect(result.month).toBe('2025-03');
  });
});

describe('goals', () => {
  const goal = (over: Record<string, unknown> = {}) => ({
    userId: 'me',
    name: 'Viagem',
    type: 'savings',
    status: 'active',
    targetAmount: 1200,
    currentAmount: 300,
    percentage: 25,
    remainingAmount: 900,
    targetDate: new Date('2027-02-01T00:00:00Z'),
    daysRemaining: 78,
    isOverdue: false,
    ...over,
  });

  it('calcula o aporte mensal necessário para metas ativas de acúmulo', async () => {
    deps.goals.list.mockResolvedValue([
      goal(),
      goal({ name: 'Sem prazo', targetDate: null, daysRemaining: null, userId: 'partner' }),
      goal({ name: 'Limite', type: 'spending_limit' }),
      goal({ name: 'Concluída', status: 'completed' }),
      goal({ name: 'Vencida', daysRemaining: -5, isOverdue: true }),
    ]);

    const result = await service.goals(family, { status: 'active' } as never);

    expect(deps.goals.list).toHaveBeenCalledWith(family, 'active', false);
    expect(result.goals[0]).toMatchObject({ name: 'Viagem', target: 1200, current: 300, remaining: 900, requiredMonthlyContribution: 300, owner: 'você', targetDate: '2027-02-01' });
    expect(result.goals[1]).toMatchObject({ owner: 'membro 1', targetDate: null });
    for (const index of [1, 2, 3, 4]) expect(result.goals[index]).not.toHaveProperty('requiredMonthlyContribution');
  });

  it('inclui arquivadas só quando o status pedido é archived', async () => {
    deps.goals.list.mockResolvedValue([]);
    await service.goals(self, { status: 'archived' } as never);
    expect(deps.goals.list).toHaveBeenCalledWith(self, 'archived', true);
  });
});

describe('accounts e creditCards', () => {
  const summary = {
    totalBalance: 1000,
    creditCardDebt: 300,
    accounts: [
      { id: 'a1', userId: 'me', name: 'Nubank', type: 'checking', institutionName: 'Nu', balance: 1000, sharedWithFamily: true },
      {
        id: 'c1', userId: 'partner', name: 'Cartão Roxo', type: 'credit_card', institutionName: null, balance: -300, sharedWithFamily: true,
        creditLimit: 2000, availableCreditLimit: 1700, lastFour: '1234', closeDate: new Date('2026-11-20T00:00:00Z'), dueDate: null,
      },
      { id: 'c2', userId: 'me', name: 'Cartão Manual', type: 'credit_card', institutionName: null, balance: 0, sharedWithFamily: false, creditLimit: null, availableCreditLimit: null, lastFour: null, closeDate: null, dueDate: null },
    ],
    creditCards: [
      {
        accountId: 'c1', connected: true, creditLimit: 2000, availableCreditLimit: 1700, usedLimit: 300, outstanding: 300,
        lastClosedBill: { dueDate: '2026-10-10', totalAmount: 250 }, openBill: { month: '2026-11', estimatedAmount: 300, partial: true },
      },
    ],
  };

  it('lista contas com dados de cartão só para cartões e rotula o dono', async () => {
    deps.accounts.getSummary.mockResolvedValue(summary);

    const result = await service.accounts(family);

    expect(result.totals).toEqual({ totalBalance: 1000, creditCardDebt: 300 });
    expect(result.accounts[0]).toEqual({ name: 'Nubank', type: 'checking', institution: 'Nu', balance: 1000, sharedWithFamily: true, owner: 'você' });
    expect(result.accounts[1]).toMatchObject({ lastFour: '1234', creditLimit: 2000, closeDate: '2026-11-20', dueDate: null, owner: 'membro 1' });
  });

  it('fatura: usa o resumo do banco e soma as compras do mês de cada cartão', async () => {
    deps.accounts.getSummary.mockResolvedValue(summary);
    db.transaction.groupBy.mockResolvedValue([{ accountId: 'c1', _sum: { amount: '320.5' } }]);

    const result = await service.creditCards(self, {} as never);

    expect(result.period).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(result.cards).toHaveLength(2);
    expect(result.cards[0]).toMatchObject({
      name: 'Cartão Roxo', connectedToBank: true, usedLimit: 300, outstanding: 300, currentMonthPurchases: 320.5,
      lastClosedBill: { dueDate: '2026-10-10', totalAmount: 250 }, openBill: { month: '2026-11', estimatedAmount: 300, partial: true },
    });
    expect(result.cards[1]).toMatchObject({ name: 'Cartão Manual', connectedToBank: false, usedLimit: null, openBill: null, currentMonthPurchases: 0 });
    expect(result.warnings).toEqual([]);
  });

  it('filtra o cartão por nome e avisa quando não encontra', async () => {
    deps.accounts.getSummary.mockResolvedValue(summary);
    db.transaction.groupBy.mockResolvedValue([]);

    const found = await service.creditCards(self, { account: 'roxo' } as never);
    expect(found.cards.map((card) => card.name)).toEqual(['Cartão Roxo']);

    const missing = await service.creditCards(self, { account: 'inexistente' } as never);
    expect(missing.cards).toEqual([]);
    expect(missing.warnings[0]).toContain('não encontrado');
    expect(db.transaction.groupBy).toHaveBeenCalledTimes(1);
  });

  it('sem cartões não consulta transações', async () => {
    deps.accounts.getSummary.mockResolvedValue({ ...summary, accounts: [summary.accounts[0]], creditCards: [] });
    const result = await service.creditCards(self, {} as never);
    expect(result.cards).toEqual([]);
    expect(db.transaction.groupBy).not.toHaveBeenCalled();
  });
});

describe('recurring', () => {
  it('lista só ativos, totaliza o mês e avisa que na visão familiar são só os do próprio usuário', async () => {
    deps.recurring.list.mockResolvedValue([
      { description: 'Aluguel', amount: 1500, type: 'expense', category: 'Moradia', account: null, dayOfMonth: 5, nextDueDate: new Date('2026-12-05T00:00:00Z'), totalInstallments: null, generated: 0, active: true },
      { description: 'Sofá', amount: 300.5, type: 'expense', category: null, account: 'Nubank', dayOfMonth: 10, nextDueDate: new Date('2026-12-10T00:00:00Z'), totalInstallments: 10, generated: 4, active: true },
      { description: 'Salário', amount: 5000, type: 'income', category: null, account: null, dayOfMonth: 1, nextDueDate: new Date('2026-12-01T00:00:00Z'), totalInstallments: null, generated: 0, active: true },
      { description: 'Antigo', amount: 99, type: 'expense', category: null, account: null, dayOfMonth: 1, nextDueDate: new Date('2026-12-01T00:00:00Z'), totalInstallments: null, generated: 0, active: false },
    ]);

    const result = await service.recurring(family);

    expect(deps.recurring.list).toHaveBeenCalledWith('me');
    expect(result.note).toContain('pessoais');
    expect(result.totals).toEqual({ monthlyExpenses: 1800.5, monthlyIncome: 5000, activeCount: 3 });
    expect(result.recurring[1]).toMatchObject({ description: 'Sofá', installments: { total: 10, generated: 4, remaining: 6 } });
    expect(result.recurring[0]).not.toHaveProperty('installments');

    expect((await service.recurring(self)).note).toBeUndefined();
  });
});
