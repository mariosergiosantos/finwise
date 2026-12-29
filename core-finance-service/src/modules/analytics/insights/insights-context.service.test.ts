jest.mock('../../../lib/prisma', () => ({
  prisma: { transaction: { groupBy: jest.fn() } },
}));
jest.mock('../analytics.service', () => ({ AnalyticsService: jest.fn() }));
jest.mock('../../accounts/account.service', () => ({ accountService: { getSummary: jest.fn() } }));
jest.mock('../../goals/goal.service', () => ({ GoalService: jest.fn() }));
jest.mock('../../recurring/recurring.service', () => ({ RecurringService: jest.fn() }));
jest.mock('../../investments/investment.service', () => ({ investmentService: {} }));
jest.mock('../../financings/financing.service', () => ({ financingService: {} }));

import { prisma } from '../../../lib/prisma';
import { selfScope } from '../../../lib/data-scope';
import { InsightsContextService, insightsContextService } from './insights-context.service';
import { matchesWhere } from '../../../test/where-matcher';

const db = prisma as unknown as { transaction: { groupBy: jest.Mock } };

const USER = '6f1c7a52-3c7e-4c5e-9a3b-1d2e3f4a5b6c';

const bucket = (key: string, amount: number, targetPct: number, income: number) => ({
  key,
  amount,
  percent: income > 0 ? Math.round((amount / income) * 1000) / 10 : 0,
  targetPct,
  targetAmount: (income * targetPct) / 100,
  status: 'ok',
});

const overviewFixture = (over: Record<string, unknown> = {}) => ({
  period: { month: 11, year: 2026 },
  totalSpent: 6000,
  totalIncome: 10000,
  buckets: [bucket('essential', 4000, 50, 10000), bucket('lifestyle', 1500, 30, 10000), bucket('future', 2000, 20, 10000)],
  unclassified: { amount: 500, percent: 5, categories: [] },
  changes: {
    monthsCompared: 3,
    previousAverage: 5500,
    deltaPercent: 9.1,
    categories: [{ category: 'Restaurantes 123.456.789-00', current: 900, average: 600, delta: 300 }],
  },
  budgetAccuracy: [{ category: 'Mercado', budgetLimit: 1000, actualSpent: 1200, isOverBudget: true }],
  saasAnalysis: [{ name: 'NETFLIX', lastAmount: 55.9, previousAmount: 44.9, status: 'increased', nextExpectedDate: '2026-12-10' }],
  ...over,
});

const makeDeps = (day: Date) => ({
  now: () => day,
  analytics: { getOverview: jest.fn().mockResolvedValue(overviewFixture()) },
  aiTools: {
    aggregateTransactions: jest.fn().mockResolvedValue({
      // topN = 8: os 8 maiores e, por ultimo, o resto agrupado
      groups: [
        { name: 'ifood', expenses: 700, previousTotal: 300 },
        { name: 'padaria', expenses: 80, previousTotal: 70 },
        ...Array.from({ length: 6 }, (_, index) => ({ name: `loja ${index}`, expenses: 10, previousTotal: 10 })),
        { name: 'Outros (4 itens)', expenses: 5000, previousTotal: 100 },
      ],
    }),
    searchTransactions: jest.fn().mockResolvedValue({
      transactions: [
        { date: '2026-11-02', description: 'Geladeira estornada', amount: 9000, refunded: 9000, type: 'expense' },
        { date: '2026-11-03', description: 'Notebook', amount: 3000, refunded: 500, type: 'expense' },
        { date: '2026-11-04', description: 'PADARIA DO ZE', amount: 12.5, type: 'expense' },
      ],
    }),
    goals: jest.fn().mockResolvedValue({
      goals: [{ name: 'Viagem', percentage: 40, remaining: 6000, overdue: false, targetDate: '2027-01-31', requiredMonthlyContribution: 4500 }],
    }),
    creditCards: jest.fn().mockResolvedValue({ cards: [{ name: 'Nubank', creditLimit: 1000, usedLimit: 960 }] }),
    recurring: jest.fn().mockResolvedValue({ totals: { monthlyExpenses: 3000, monthlyIncome: 0, activeCount: 4 } }),
    accounts: jest.fn().mockResolvedValue({ totals: { totalBalance: 4000, creditCardDebt: 960 } }),
  },
  portfolio: {
    investments: jest.fn().mockResolvedValue({ totals: { currentValue: 3000 } }),
    financings: jest.fn().mockResolvedValue({ totals: { monthlyPayments: 2500.5 } }),
  },
  logger: { warn: jest.fn() },
});

const historyRows = [
  { transactionDate: new Date('2026-06-10T00:00:00Z'), _count: { _all: 3 } },
  { transactionDate: new Date('2026-06-20T00:00:00Z'), _count: { _all: 2 } },
  { transactionDate: new Date('2026-10-05T00:00:00Z'), _count: { _all: 4 } },
  { transactionDate: new Date('2026-11-02T00:00:00Z'), _count: { _all: 7 } },
  { transactionDate: new Date('2026-11-15T00:00:00Z'), _count: { _all: 5 } },
];

/** Os 12 meses do histórico, pelo mês de competência. */
const range = { gte: new Date('2025-12-01T00:00:00.000Z'), lte: new Date('2026-11-30T23:59:59.999Z') };
const historyRange = { OR: [{ billingMonth: range }, { billingMonth: null, transactionDate: range }] };

beforeEach(() => {
  jest.resetAllMocks();
  db.transaction.groupBy.mockResolvedValue(historyRows);
});

describe('InsightsContextService', () => {
  it('exporta uma instancia padrao', () => {
    expect(insightsContextService).toBeInstanceOf(InsightsContextService);
  });

  describe('mês de competência', () => {
    const december = { billingMonth: new Date('2026-12-01'), transactionDate: new Date('2026-11-29'), _count: { _all: 2 } };
    const november = { billingMonth: null, transactionDate: new Date('2026-11-02'), _count: { _all: 1 } };

    it.each([
      ['novembro', '2026-11-18T15:00:00Z', 1, 1],
      ['dezembro', '2026-12-18T15:00:00Z', 2, 2],
    ])('em %s, a compra de 29/11 da fatura de dezembro conta só em dezembro', async (_name, today, transactionCount, monthsOfHistory) => {
      db.transaction.groupBy.mockImplementation(async ({ where }) =>
        [december, november].filter((row) => matchesWhere(row, { AND: where.AND })));

      const context = await new InsightsContextService(makeDeps(new Date(today))).build(USER);

      expect(context.summary).toMatchObject({ transactionCount, monthsOfHistory });
    });
  });

  describe('mes corrente (dia 8 em diante)', () => {
    it('analisa o mes atual, projeta o gasto e consulta as fontes com o periodo do mes', async () => {
      const deps = makeDeps(new Date('2026-11-18T15:00:00Z'));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period).toEqual({
        today: '2026-11-18',
        dayOfMonth: 18,
        daysInMonth: 30,
        focus: 'current_month',
        label: 'novembro de 2026 (dia 18 de 30)',
        from: '2026-11-01',
        to: '2026-11-30',
      });
      expect(context.summary).toEqual({
        income: 10000,
        expenses: 6000,
        net: 4000,
        savingsRatePercent: 40,
        projectedMonthExpenses: 10000,
        avgMonthlyExpenses: 5500,
        monthsOfHistory: 3,
        transactionCount: 12,
      });

      const scope = selfScope(USER);
      expect(deps.analytics.getOverview).toHaveBeenCalledWith(scope, 11, 2026);
      expect(deps.aiTools.aggregateTransactions).toHaveBeenCalledWith(scope, expect.objectContaining({
        period: 'custom', from: '2026-11-01', to: '2026-11-30', groupBy: 'merchant', topN: 8, compareWithPreviousPeriod: true, type: 'expense',
      }));
      expect(deps.aiTools.searchTransactions).toHaveBeenCalledWith(scope, expect.objectContaining({
        period: 'custom', from: '2026-11-01', to: '2026-11-30', type: 'expense', sortBy: 'amount_desc', limit: 10,
      }));
      expect(deps.aiTools.goals).toHaveBeenCalledWith(scope, expect.objectContaining({ status: 'active' }));
      expect(deps.portfolio.financings).toHaveBeenCalledWith(scope, expect.objectContaining({ status: 'active' }));

      // historico: 12 meses ate o fim do mes atual, so o que entra nos totais
      expect(db.transaction.groupBy).toHaveBeenCalledWith(expect.objectContaining({
        by: ['billingMonth', 'transactionDate'],
        where: expect.objectContaining({
          userId: USER,
          excludedFromTotals: false,
          AND: [historyRange],
        }),
      }));
    });

    it('monta os sinais a partir das fontes, com texto livre saneado', async () => {
      const context = await new InsightsContextService(makeDeps(new Date('2026-11-18T15:00:00Z'))).build(USER);
      const ids = context.signals.map((signal) => signal.id);

      expect(ids).toEqual(expect.arrayContaining([
        'budget_over:Mercado',
        'category_spike:Restaurantes [CPF]',
        'merchant_spike:ifood',
        'subscription_increased:NETFLIX',
        'spending_pace',
        'card_limit_high:Nubank',
        'fixed_costs_high',
        'large_expense:Notebook',
        'emergency_reserve_low',
      ]));
      // mes em andamento: saldo e renda parciais nao geram meta atrasada nem taxa de poupanca
      expect(ids).not.toContain('goal_behind:Viagem');
      expect(ids).not.toContain('good_savings_rate');
      // "Outros (N itens)" e o resto do topN, nunca um estabelecimento
      expect(ids.some((id) => id.startsWith('merchant_spike:Outros'))).toBe(false);
      expect(context.signals[0].severity).toBe('high');
    });

    it('dia 8 ja e mes corrente', async () => {
      const deps = makeDeps(new Date('2026-11-08T12:00:00Z'));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period.focus).toBe('current_month');
      // Antes do dia 15 a projecao linear infla a despesa fixa do comeco do mes: nao sai.
      expect(context.summary.projectedMonthExpenses).toBeNull();
      expect(deps.analytics.getOverview).toHaveBeenCalledWith(selfScope(USER), 11, 2026);
    });
  });

  describe('fuso de Sao Paulo', () => {
    it('23:30 do dia 30 em Sao Paulo (02:30 UTC do dia 1) ainda e 30 de novembro, mes corrente', async () => {
      const deps = makeDeps(new Date('2026-11-30T23:30:00-03:00'));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period).toEqual({
        today: '2026-11-30',
        dayOfMonth: 30,
        daysInMonth: 30,
        focus: 'current_month',
        label: 'novembro de 2026 (dia 30 de 30)',
        from: '2026-11-01',
        to: '2026-11-30',
      });
      expect(deps.analytics.getOverview).toHaveBeenCalledWith(selfScope(USER), 11, 2026);
      expect(context.summary.projectedMonthExpenses).toBe(6000);
      // os intervalos continuam em UTC, como as datas das transacoes
      expect(db.transaction.groupBy).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          AND: [historyRange],
        }),
      }));
    });

    it('meia-noite do dia 1 em Sao Paulo ja e o novo mes (e olha o mes fechado)', async () => {
      const deps = makeDeps(new Date('2026-12-01T03:00:00Z'));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period).toMatchObject({ today: '2026-12-01', dayOfMonth: 1, daysInMonth: 31, focus: 'last_closed_month', from: '2026-11-01', to: '2026-11-30' });
    });
  });

  describe('mes fechado (ate o dia 7)', () => {
    it('com o mes fechado saem meta atrasada e taxa de poupanca', async () => {
      const context = await new InsightsContextService(makeDeps(new Date('2026-11-05T15:00:00Z'))).build(USER);
      const ids = context.signals.map((signal) => signal.id);

      expect(ids).toEqual(expect.arrayContaining(['goal_behind:Viagem', 'good_savings_rate']));
      expect(ids).not.toContain('spending_pace');
    });

    it('dia 7 (23:59 em Sao Paulo) analisa o mes anterior, sem projecao', async () => {
      const deps = makeDeps(new Date('2026-11-08T02:59:59Z'));
      deps.analytics.getOverview.mockResolvedValue(overviewFixture({ period: { month: 10, year: 2026 } }));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period).toEqual({
        today: '2026-11-07',
        dayOfMonth: 7,
        daysInMonth: 30,
        focus: 'last_closed_month',
        label: 'outubro de 2026 (mês fechado)',
        from: '2026-10-01',
        to: '2026-10-31',
      });
      expect(context.summary.projectedMonthExpenses).toBeNull();
      expect(context.summary.transactionCount).toBe(4);
      expect(deps.analytics.getOverview).toHaveBeenCalledWith(selfScope(USER), 10, 2026);
      expect(deps.aiTools.aggregateTransactions).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ from: '2026-10-01', to: '2026-10-31' }));
    });

    it('em janeiro olha dezembro do ano anterior', async () => {
      const deps = makeDeps(new Date('2027-01-03T10:00:00Z'));
      const context = await new InsightsContextService(deps).build(USER);

      expect(context.period).toMatchObject({ focus: 'last_closed_month', label: 'dezembro de 2026 (mês fechado)', from: '2026-12-01', to: '2026-12-31', daysInMonth: 31 });
      expect(deps.analytics.getOverview).toHaveBeenCalledWith(selfScope(USER), 12, 2026);
    });
  });

  it('sem renda a taxa de poupanca e null', async () => {
    const deps = makeDeps(new Date('2026-11-18T15:00:00Z'));
    deps.analytics.getOverview.mockResolvedValue(overviewFixture({ totalIncome: 0 }));
    const context = await new InsightsContextService(deps).build(USER);

    expect(context.summary.savingsRatePercent).toBeNull();
    expect(context.summary.net).toBe(-6000);
  });

  it('usuario sem historico: media null e zero meses', async () => {
    const deps = makeDeps(new Date('2026-11-18T15:00:00Z'));
    db.transaction.groupBy.mockResolvedValue([]);
    deps.analytics.getOverview.mockResolvedValue(overviewFixture({
      changes: { monthsCompared: 0, previousAverage: null, deltaPercent: null, categories: [] },
    }));
    const context = await new InsightsContextService(deps).build(USER);

    expect(context.summary).toMatchObject({ avgMonthlyExpenses: null, monthsOfHistory: 0, transactionCount: 0 });
    expect(context.signals.some((signal) => signal.kind === 'emergency_reserve_low')).toBe(false);
  });

  it('falha numa fonte secundaria nao derruba o contexto: loga e segue sem os sinais dela', async () => {
    const deps = makeDeps(new Date('2026-11-18T15:00:00Z'));
    deps.portfolio.investments.mockRejectedValue(new Error('db down'));
    deps.aiTools.creditCards.mockRejectedValue(new Error('timeout'));
    deps.aiTools.aggregateTransactions.mockRejectedValue(new Error('boom'));
    deps.portfolio.financings.mockRejectedValue(new Error('boom'));

    const context = await new InsightsContextService(deps).build(USER);
    const kinds = context.signals.map((signal) => signal.kind);

    expect(kinds).not.toContain('emergency_reserve_low');
    expect(kinds).not.toContain('card_limit_high');
    expect(kinds).not.toContain('merchant_spike');
    expect(kinds).toContain('budget_over');
    // fixos sem os financiamentos: 3000 de 10000 nao passa de 50%
    expect(kinds).not.toContain('fixed_costs_high');
    expect(deps.logger.warn).toHaveBeenCalledTimes(4);
    expect(deps.logger.warn).toHaveBeenCalledWith(expect.objectContaining({ userId: USER, source: 'investments' }), expect.any(String));
  });

  it('falha nas fontes principais propaga o erro', async () => {
    const deps = makeDeps(new Date('2026-11-18T15:00:00Z'));
    deps.analytics.getOverview.mockRejectedValue(new Error('db down'));

    await expect(new InsightsContextService(deps).build(USER)).rejects.toThrow('db down');
  });

  it('nao leva transacoes cruas: so periodo, resumo e sinais', async () => {
    const context = await new InsightsContextService(makeDeps(new Date('2026-11-18T15:00:00Z'))).build(USER);

    expect(Object.keys(context).sort()).toEqual(['period', 'signals', 'summary']);
    const json = JSON.stringify(context);
    expect(json).not.toContain('PADARIA DO ZE');
    expect(json).not.toContain('123.456.789-00');
    expect(json).not.toContain('recent_transactions');
  });
});
