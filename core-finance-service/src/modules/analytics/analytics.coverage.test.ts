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

import { prisma } from '../../lib/prisma';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();
const txFindMany = prisma.transaction.findMany as jest.Mock;
// Os orçamentos vigentes (versão por mês) são testados em effective-budgets.test.ts.
const budgetFindMany = findEffectiveBudgets as jest.Mock;

beforeEach(() => jest.resetAllMocks());

describe('getRule503020', () => {
  it('classifica em essential/lifestyle/savings e calcula percentuais', async () => {
    txFindMany.mockResolvedValue([
      { amount: '5000', type: 'income', category: null, subCategory: null },
      { amount: '1000', type: 'expense', category: { ruleType: 'ESSENTIAL' }, subCategory: null },
      { amount: '1000', type: 'expense', category: null, subCategory: { ruleType: 'FINANCIAL_GOALS' } },
      { amount: '500', type: 'expense', category: null, subCategory: null },
    ]);
    const result = await service.getRule503020('user-1', 5, 2026);
    expect(result).toEqual({ totalIncome: 5000, essentialPercent: 20, lifestylePercent: 10, savingsPercent: 20 });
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
    const starts = txFindMany.mock.calls.map(([args]) => args.where.transactionDate.gte.toISOString().slice(0, 10));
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
  it('agrega regra financeira, health score, budgets e rankings (dataset saudável)', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([{ name: 'NETFLIX', status: 'active' }]);
    txFindMany.mockResolvedValue([
      { amount: '5000', type: 'income', account: { name: 'Nubank' }, category: null, subCategory: null },
      { amount: '1000', type: 'expense', account: { name: 'Nubank' }, category: { id: 'c1', name: 'Casa', ruleType: 'ESSENTIAL' }, subCategory: { id: 's1', name: 'Aluguel', ruleType: null } },
      { amount: '500', type: 'expense', account: null, category: { id: 'c2', name: 'Lazer', ruleType: null }, subCategory: null },
      { amount: '1000', type: 'expense', account: { name: 'Itau' }, category: { id: 'c3', name: 'Invest', ruleType: 'FINANCIAL_GOALS' }, subCategory: null },
    ]);
    budgetFindMany.mockResolvedValue([{ monthlyLimit: '1200', category: { id: 'c1', name: 'Casa' } }]);

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.period).toEqual({ month: 5, year: 2026 });
    expect(result.totalIncome).toBe(5000);
    expect(result.totalSpent).toBe(2500);
    expect(result.financialRule.essential).toBe(1000);
    expect(result.healthGoal.details).toEqual({ essentialOk: true, lifestyleOk: true, savingsOk: true });
    expect(result.saasAnalysis).toHaveLength(1);
    expect(result.budgetAccuracy[0]).toMatchObject({ category: 'Casa', actualSpent: 1000, isOverBudget: false });
    expect(result.spendingByCategory[0].percentage).toBeGreaterThan(0);
    expect(result.topSubcategories[0]).toMatchObject({ subcategory: 'Aluguel', category: 'Casa' });
    expect(result.spendingByInstitution.find((i) => i.institution === 'Nao informado')).toBeDefined();
  });

  it('lida com dataset vazio (health crítico, percentuais 0)', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany.mockResolvedValue([]);
    budgetFindMany.mockResolvedValue([]);

    const result = await service.getOverview('user-1', 5, 2026);

    expect(result.totalSpent).toBe(0);
    expect(result.healthGoal.status).toBe('good');
    expect(result.spendingByCategory).toEqual([]);
  });

  it('health crítico quando gastos excedem muito a renda', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany.mockResolvedValue([
      { amount: '1000', type: 'income', account: { name: 'A' }, category: null, subCategory: null },
      { amount: '5000', type: 'expense', account: { name: 'A' }, category: { id: 'c1', name: 'Casa', ruleType: 'ESSENTIAL' }, subCategory: null },
      { amount: '5000', type: 'expense', account: { name: 'A' }, category: { id: 'c2', name: 'Lazer', ruleType: null }, subCategory: null },
    ]);
    budgetFindMany.mockResolvedValue([]);
    const result = await service.getOverview('user-1', 5, 2026);
    expect(result.healthGoal.status).toBe('critical');
  });

  it('health warning para desvio moderado de estilo de vida', async () => {
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    txFindMany.mockResolvedValue([
      { amount: '1000', type: 'income', account: { name: 'A' }, category: null, subCategory: null },
      { amount: '400', type: 'expense', account: { name: 'A' }, category: { id: 'c1', name: 'Casa', ruleType: 'ESSENTIAL' }, subCategory: null },
      { amount: '600', type: 'expense', account: { name: 'A' }, category: { id: 'c2', name: 'Lazer', ruleType: null }, subCategory: null },
    ]);
    budgetFindMany.mockResolvedValue([]);
    const result = await service.getOverview('user-1', 5, 2026);
    expect(result.healthGoal.status).toBe('warning');
  });
});
