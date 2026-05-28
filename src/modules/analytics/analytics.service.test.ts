jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (target: unknown) => target,
}));

import { prisma } from '../../lib/prisma';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();

describe('AnalyticsService.buildInsightsContext', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('retorna contexto com summary, subscriptions, budgets_variance e recent_transactions', async () => {
    const now = new Date();
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      {
        description: 'Mercado',
        amount: '200',
        type: 'expense',
        transactionDate: now,
        billingDate: now,
        category: { name: 'Alimentação', ruleType: 'ESSENTIAL' },
        subCategory: null,
        account: 'Nubank',
      },
    ]);

    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({
      totalIncome: 5000,
      essentialPercent: 40,
      lifestylePercent: 30,
      savingsPercent: 20,
    });
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([
      { name: 'NETFLIX', lastAmount: 39.9, nextExpectedDate: '2025-07-01', status: 'active' },
    ]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([
      { category: 'Alimentação', budgetLimit: 1000, actualSpent: 200, remaining: 800, varianceAmount: 800, variancePercentage: 20, isOverBudget: false },
    ]);

    const result = await service.buildInsightsContext('user-1');

    expect(result).toMatchObject({
      summary: expect.objectContaining({ totalIncome: 5000 }),
      subscriptions: expect.arrayContaining([expect.objectContaining({ name: 'NETFLIX' })]),
      budgets_variance: expect.arrayContaining([expect.objectContaining({ category: 'Alimentação' })]),
      recent_transactions: expect.any(Array),
    });
  });

  it('sanitiza CPF e CNPJ nas descrições das transações', async () => {
    const now = new Date();
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      {
        description: 'Pix para 123.456.789-00 teste',
        amount: '100',
        type: 'expense',
        transactionDate: now,
        billingDate: now,
        category: { name: 'Outros' },
        subCategory: null,
        account: null,
      },
    ]);

    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({});
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.buildInsightsContext('user-1');

    expect(result.recent_transactions[0].description).toContain('[CPF]');
    expect(result.recent_transactions[0].description).not.toMatch(/\d{3}\.\d{3}\.\d{3}-\d{2}/);
  });

  it('retorna recent_transactions vazio quando não há transações', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({});
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.buildInsightsContext('user-1');

    expect(result.recent_transactions).toEqual([]);
    expect(result.subscriptions).toEqual([]);
    expect(result.budgets_variance).toEqual([]);
  });
});
