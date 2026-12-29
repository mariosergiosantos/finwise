jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn() },
  },
}));

jest.mock('../budgets/effective-budgets', () => ({
  findEffectiveBudgets: jest.fn(),
}));

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (target: unknown) => target,
}));

jest.mock('../income-plan/income-plan.service', () => ({
  incomePlanService: { get: jest.fn() },
}));

jest.mock('./future-contributions', () => ({
  findFutureContributions: jest.fn(),
}));

import { prisma } from '../../lib/prisma';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { incomePlanService } from '../income-plan/income-plan.service';
import { findFutureContributions } from './future-contributions';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();
const txFindMany = prisma.transaction.findMany as jest.Mock;
// Os orçamentos vigentes (versão por mês) são testados em effective-budgets.test.ts.
const budgetFindMany = findEffectiveBudgets as jest.Mock;

const planGet = incomePlanService.get as jest.Mock;
const contributionsFind = findFutureContributions as jest.Mock;
const defaultPlan = { essentialPct: 50, lifestylePct: 30, futurePct: 20, preset: '50-30-20', isCustomized: false };

beforeEach(() => {
  jest.resetAllMocks();
  planGet.mockResolvedValue(defaultPlan);
  contributionsFind.mockResolvedValue({ goalContributions: 0, investmentTransfers: 0 });
});

describe('getRule503020', () => {
  it('classifica nas fatias, separa o sem tipo e soma o dinheiro guardado em Futuro', async () => {
    txFindMany.mockResolvedValue([
      { amount: '5000', type: 'income', category: null, subCategory: null },
      { amount: '1000', type: 'expense', category: { ruleType: 'ESSENTIAL' }, subCategory: null },
      { amount: '500', type: 'expense', category: { ruleType: 'LIFESTYLE' }, subCategory: null },
      { amount: '500', type: 'expense', category: null, subCategory: { ruleType: 'FINANCIAL_GOALS' } },
      { amount: '250', type: 'expense', category: null, subCategory: null },
    ]);
    contributionsFind.mockResolvedValue({ goalContributions: 300, investmentTransfers: 200 });
    planGet.mockResolvedValue({ essentialPct: 60, lifestylePct: 20, futurePct: 20, preset: '60-20-20', isCustomized: true });

    const result = await service.getRule503020('user-1', 5, 2026);

    expect(result).toEqual({
      totalIncome: 5000,
      essentialPercent: 20,
      lifestylePercent: 10,
      savingsPercent: 20,
      unclassifiedPercent: 5,
      targets: { essential: 60, lifestyle: 20, future: 20 },
    });
    expect(planGet).toHaveBeenCalledWith('user-1');
  });

  it('retorna percentuais 0 quando sem renda', async () => {
    txFindMany.mockResolvedValue([{ amount: '100', type: 'expense', category: null, subCategory: null }]);
    const result = await service.getRule503020('user-1', 5, 2026);
    expect(result).toMatchObject({ totalIncome: 0, essentialPercent: 0, lifestylePercent: 0, savingsPercent: 0 });
  });
});

describe('getSaaSHunter', () => {
  it('detecta assinaturas recorrentes (active/increased/duplicate) e ignora ruídos', async () => {
    txFindMany.mockResolvedValue([
      // NETFLIX: recorrência estável -> active
      { id: '1', description: 'NETFLIX', amount: '39.90', transactionDate: new Date('2026-01-01') },
      { id: '2', description: 'NETFLIX', amount: '39.90', transactionDate: new Date('2026-01-31') },
      // SPOTIFY: estável + aumento -> increased
      { id: '3', description: 'SPOTIFY', amount: '20', transactionDate: new Date('2026-01-01') },
      { id: '4', description: 'SPOTIFY', amount: '20', transactionDate: new Date('2026-01-31') },
      { id: '5', description: 'SPOTIFY', amount: '25', transactionDate: new Date('2026-03-02') },
      // AMAZON: estável + cobrança duplicada -> duplicate
      { id: '6', description: 'AMAZON', amount: '10', transactionDate: new Date('2026-01-01') },
      { id: '7', description: 'AMAZON', amount: '10', transactionDate: new Date('2026-01-31') },
      { id: '8', description: 'AMAZON', amount: '10', transactionDate: new Date('2026-02-05') },
      // descrição só com números -> ignorada
      { id: '9', description: '123456', amount: '5', transactionDate: new Date('2026-01-01') },
      { id: '10', description: '123456', amount: '5', transactionDate: new Date('2026-01-31') },
      // ocorrência única -> ignorada
      { id: '11', description: 'UNICO', amount: '9', transactionDate: new Date('2026-01-01') },
    ]);

    const result = await service.getSaaSHunter('user-1');
    const byName = Object.fromEntries(result.map((s) => [s.name, s.status]));
    expect(byName.NETFLIX).toBe('active');
    expect(byName.SPOTIFY).toBe('increased');
    expect(byName.AMAZON).toBe('duplicate');
    expect(byName.UNICO).toBeUndefined();
    expect(result.find((s) => s.name === 'NETFLIX')?.lastAmount).toBe(39.9);
  });

  it('retorna vazio quando sem transações', async () => {
    txFindMany.mockResolvedValue([]);
    expect(await service.getSaaSHunter('user-1')).toEqual([]);
  });

  // Parcela não é assinatura: "SAMSUNG 07/21", "08/21"... viravam a mesma "assinatura" mensal
  // (os dígitos somem na normalização) e inflavam o total de assinaturas dos insights.
  it('ignora parcelas: busca só sem parcelamento e até hoje, e descarta descrição com N/M', async () => {
    txFindMany.mockResolvedValue([
      { id: '1', description: 'SAMSUNG NO ITAU   07/21', amount: '204.80', transactionDate: new Date('2026-01-01') },
      { id: '2', description: 'SAMSUNG NO ITAU   08/21', amount: '204.80', transactionDate: new Date('2026-01-31') },
      { id: '3', description: 'PARC*AMAZON 1/3', amount: '100', transactionDate: new Date('2026-01-01') },
      { id: '4', description: 'PARC*AMAZON 2/3', amount: '100', transactionDate: new Date('2026-01-31') },
      { id: '5', description: 'NETFLIX', amount: '39.90', transactionDate: new Date('2026-01-01') },
      { id: '6', description: 'NETFLIX', amount: '39.90', transactionDate: new Date('2026-01-31') },
    ]);

    const result = await service.getSaaSHunter('user-1');

    expect(result.map((s) => s.name)).toEqual(['NETFLIX']);
    const where = txFindMany.mock.calls[0][0].where;
    expect(where.AND).toEqual([{ OR: [{ installmentsTotal: null }, { installmentsTotal: { lte: 1 } }] }]);
    expect(where.transactionDate.lte).toBeInstanceOf(Date);
  });
});

describe('getBudgetVariance', () => {
  it('calcula gasto real, sobra e flag de estouro com fallback Outros', async () => {
    budgetFindMany.mockResolvedValue([
      { monthlyLimit: '1000', category: { id: 'c1', name: 'Alimentação' } },
      { monthlyLimit: '200', category: null },
    ]);
    txFindMany.mockResolvedValue([
      { amount: '1200', category: { name: 'Alimentação' } },
      { amount: '50', category: null },
    ]);
    const result = await service.getBudgetVariance('user-1', 5, 2026);
    expect(result[0]).toMatchObject({ category: 'Alimentação', actualSpent: 1200, remaining: -200, isOverBudget: true, variancePercentage: 120 });
    expect(result[1]).toMatchObject({ category: 'Outros', actualSpent: 50, isOverBudget: false });
  });

  it('variancePercentage 0 quando limite zero', async () => {
    budgetFindMany.mockResolvedValue([{ monthlyLimit: '0', category: { id: 'c1', name: 'X' } }]);
    txFindMany.mockResolvedValue([]);
    const result = await service.getBudgetVariance('user-1', 5, 2026);
    expect(result[0].variancePercentage).toBe(0);
  });
});

describe('getBudgetSpending', () => {
  it('agrega despesas por categoria com fallback Outros', async () => {
    txFindMany.mockResolvedValue([
      { amount: '100', category: { name: 'Lazer' } },
      { amount: '40', category: null },
      { amount: '10', category: { name: 'Lazer' } },
    ]);
    const result = await service.getBudgetSpending('user-1', 5, 2026);
    expect(result).toEqual({ Lazer: 110, Outros: 40 });
  });
});

describe('getSummary', () => {
  it('com mês e ano, devolve os 6 meses que terminam nele (virando o ano)', async () => {
    txFindMany.mockResolvedValue([]);

    const result = await service.getSummary('user-1', 3, 2026);

    expect(result).toHaveLength(6);
    const starts = txFindMany.mock.calls.map(([args]) => args.where.AND[0].OR[0].billingMonth.gte.toISOString().slice(0, 10));
    expect(starts).toEqual(['2025-10-01', '2025-11-01', '2025-12-01', '2026-01-01', '2026-02-01', '2026-03-01']);
  });

  it('retorna 6 meses com income/expenses arredondados', async () => {
    txFindMany.mockResolvedValue([
      { amount: '1000.4', type: 'income' },
      { amount: '300.6', type: 'expense' },
    ]);
    const result = await service.getSummary('user-1');
    expect(result).toHaveLength(6);
    expect(result[0]).toMatchObject({ income: 1000, expenses: 301 });
    expect(typeof result[0].month).toBe('string');
  });
});

describe('getOverview', () => {
  it('monta as fatias contra o plano, rankings, sem tipo e oportunidades', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([
      { name: 'NETFLIX', status: 'active', lastAmount: 39.9, previousAmount: 39.9 },
      { name: 'SPOTIFY', status: 'increased', lastAmount: 24.9, previousAmount: 21.9 },
      { name: 'ACADEMIA', status: 'duplicate', lastAmount: 99, previousAmount: 99 },
    ]);
    txFindMany
      .mockResolvedValueOnce([
        { amount: '5000', type: 'income', category: null, subCategory: null },
        { amount: '1000', type: 'expense', category: { id: 'c1', name: 'Casa', ruleType: 'ESSENTIAL' }, subCategory: { id: 's1', name: 'Aluguel', ruleType: null } },
        // A subcategoria vale antes da categoria: Uber é Estilo de vida dentro de Transporte (Essencial).
        { amount: '200', type: 'expense', category: { id: 'c5', name: 'Transporte', ruleType: 'ESSENTIAL' }, subCategory: { id: 's2', name: 'Uber', ruleType: 'LIFESTYLE' } },
        { amount: '1500', type: 'expense', category: { id: 'c2', name: 'Lazer', ruleType: 'LIFESTYLE' }, subCategory: null },
        { amount: '300', type: 'expense', category: { id: 'c3', name: 'Pets', ruleType: null, isSystem: false }, subCategory: null },
        { amount: '100', type: 'expense', category: { id: 'c6', name: 'Alimentação', ruleType: null, isSystem: true }, subCategory: null },
        { amount: '200', type: 'expense', category: { id: 'c4', name: 'Previdência', ruleType: 'FINANCIAL_GOALS' }, subCategory: null },
      ])
      .mockResolvedValueOnce([]);
    budgetFindMany.mockResolvedValue([
      { monthlyLimit: '1200', category: { id: 'c1', name: 'Casa' } },
      { monthlyLimit: '1000', category: { id: 'c2', name: 'Lazer' } },
    ]);
    contributionsFind.mockResolvedValue({ goalContributions: 400, investmentTransfers: 100 });

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.period).toEqual({ month: 5, year: 2026 });
    expect(result.totalIncome).toBe(5000);
    expect(result.totalSpent).toBe(3300);
    expect(txFindMany.mock.calls[0][0].select.category.select).toMatchObject({ isSystem: true });
    expect(result.plan).toEqual(defaultPlan);
    expect(result.buckets).toEqual([
      { key: 'essential', amount: 1000, percent: 20, targetPct: 50, targetAmount: 2500, status: 'ok' },
      { key: 'lifestyle', amount: 1700, percent: 34, targetPct: 30, targetAmount: 1500, status: 'over' },
      { key: 'future', amount: 700, percent: 14, targetPct: 20, targetAmount: 1000, status: 'under' },
    ]);
    expect(result.unclassified).toEqual({
      amount: 400,
      percent: 8,
      categories: [
        { id: 'c3', name: 'Pets', isSystem: false, amount: 300 },
        { id: 'c6', name: 'Alimentação', isSystem: true, amount: 100 },
      ],
    });
    expect(result.financialRule).toMatchObject({ essential: 1000, lifestyle: 1700, savings: 700, savingsPercent: 14 });
    expect(result.budgetAccuracy[0]).toMatchObject({ category: 'Casa', actualSpent: 1000, isOverBudget: false });
    expect(result.savingsOpportunities).toEqual([
      { kind: 'subscription_increased', name: 'SPOTIFY', amount: 24.9, previousAmount: 21.9 },
      { kind: 'subscription_duplicate', name: 'ACADEMIA', amount: 99, previousAmount: 99 },
      { kind: 'budget_over', name: 'Lazer', amount: 1500, budgetLimit: 1000, excess: 500 },
    ]);
    expect(result.spendingByCategory[0]).toMatchObject({ category: 'Lazer', amount: 1500 });
    expect(result.topSubcategories[0]).toMatchObject({ subcategory: 'Aluguel', category: 'Casa' });
    expect(result.changes).toEqual({ monthsCompared: 0, previousAverage: null, deltaPercent: null, categories: [] });
    expect(contributionsFind).toHaveBeenCalledWith(
      expect.objectContaining({ requesterId: 'user-1' }),
      new Date(Date.UTC(2026, 4, 1)),
      new Date(Date.UTC(2026, 5, 0, 23, 59, 59, 999)),
    );
  });

  it('compara o mês com a média dos meses anteriores que tiveram gasto', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany
      .mockResolvedValueOnce([
        { amount: '600', type: 'expense', category: { id: 'c1', name: 'Restaurantes', ruleType: 'LIFESTYLE' }, subCategory: null },
        { amount: '100', type: 'expense', category: { id: 'c2', name: 'Transporte', ruleType: 'ESSENTIAL' }, subCategory: null },
      ])
      .mockResolvedValueOnce([
        // Dois meses com gasto (fevereiro vazio não entra na média).
        { amount: '200', transactionDate: new Date(Date.UTC(2026, 2, 10)), category: { name: 'Restaurantes' } },
        { amount: '300', transactionDate: new Date(Date.UTC(2026, 2, 12)), category: { name: 'Transporte' } },
        { amount: '200', transactionDate: new Date(Date.UTC(2026, 3, 5)), category: { name: 'Restaurantes' } },
        { amount: '100', transactionDate: new Date(Date.UTC(2026, 3, 7)), category: { name: 'Transporte' } },
        { amount: '100', transactionDate: new Date(Date.UTC(2026, 3, 9)), category: null },
      ]);
    budgetFindMany.mockResolvedValue([]);

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.changes).toEqual({
      monthsCompared: 2,
      previousAverage: 450,
      deltaPercent: 55.6,
      categories: [
        { category: 'Restaurantes', current: 600, average: 200, delta: 400 },
        { category: 'Transporte', current: 100, average: 200, delta: -100 },
        { category: 'Outros', current: 0, average: 50, delta: -50 },
      ],
    });
    expect(txFindMany.mock.calls[1][0].where).toMatchObject({
      type: 'expense',
      AND: [{ OR: [
        { billingMonth: { gte: new Date(Date.UTC(2026, 1, 1)), lt: new Date(Date.UTC(2026, 4, 1)) } },
        { billingMonth: null, transactionDate: { gte: new Date(Date.UTC(2026, 1, 1)), lt: new Date(Date.UTC(2026, 4, 1)) } },
      ] }],
    });
  });

  it('despesa sem categoria entra como "Sem categoria" no sem tipo', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany
      .mockResolvedValueOnce([
        { amount: '1000', type: 'income', category: null, subCategory: null },
        { amount: '80', type: 'expense', category: null, subCategory: null },
        { amount: '20', type: 'expense', category: null, subCategory: null },
      ])
      .mockResolvedValueOnce([]);
    budgetFindMany.mockResolvedValue([]);

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.unclassified).toEqual({
      amount: 100,
      percent: 10,
      categories: [{ id: null, name: 'Sem categoria', isSystem: false, amount: 100 }],
    });
    expect(result.spendingByCategory).toEqual([{ category: 'Outros', amount: 100, percentage: 100 }]);
  });

  it('lida com dataset vazio (percentuais 0, sem comparação)', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany.mockResolvedValue([]);
    budgetFindMany.mockResolvedValue([]);

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.totalSpent).toBe(0);
    expect(result.buckets.map((bucket) => bucket.percent)).toEqual([0, 0, 0]);
    expect(result.unclassified).toEqual({ amount: 0, percent: 0, categories: [] });
    expect(result.savingsOpportunities).toEqual([]);
    expect(result.spendingByCategory).toEqual([]);
  });
});
