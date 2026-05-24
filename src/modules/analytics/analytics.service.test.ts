jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-service.client', () => ({
  aiServiceClient: {
    generateFinancialInsights: jest.fn(),
    getFinancialInsights: jest.fn(),
  },
}));

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (target: unknown) => target,
}));

import { aiServiceClient } from '../../lib/ai-service.client';
import { prisma } from '../../lib/prisma';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();

describe('AnalyticsService.generateAIInsights', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('coleta contexto, chama aiServiceClient.generateFinancialInsights e retorna insights mapeados', async () => {
    const now = new Date();
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      {
        description: 'Mercado',
        amount: '200',
        type: 'expense',
        transactionDate: now,
        category: { name: 'Alimentação' },
      },
    ]);

    const insights = [
      {
        id: 'id-1',
        userId: 'user-1',
        title: 'Tip',
        description: 'Dica',
        savingsAmount: 100,
        type: 'saving',
        createdAt: now.toISOString(),
      },
    ];
    (aiServiceClient.generateFinancialInsights as jest.Mock).mockResolvedValue(insights);

    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({ essential: 0, lifestyle: 0, financial_goals: 0, income: 0 });
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.generateAIInsights('user-1');

    expect(aiServiceClient.generateFinancialInsights).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        summary: expect.any(Object),
        subscriptions: expect.any(Array),
        budgets_variance: expect.any(Array),
        recent_transactions: expect.any(Array),
      }),
    );
    expect(result[0]).toMatchObject({
      title: 'Tip',
      savings_amount: 100,
      created_at: now.toISOString(),
    });
  });

  it('retorna array vazio quando aiServiceClient retorna vazio (fail-open)', async () => {
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (aiServiceClient.generateFinancialInsights as jest.Mock).mockResolvedValue([]);
    jest.spyOn(service as any, 'getRule503020').mockResolvedValue({});
    jest.spyOn(service as any, 'getSaaSHunter').mockResolvedValue([]);
    jest.spyOn(service as any, 'getBudgetVariance').mockResolvedValue([]);

    const result = await service.generateAIInsights('user-1');

    expect(result).toEqual([]);
  });
});

describe('AnalyticsService.getAIInsights', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('delega para aiServiceClient.getFinancialInsights e mapeia resultado', async () => {
    const now = new Date().toISOString();
    const insights = [
      {
        id: 'id-1',
        userId: 'user-1',
        title: 'Alert',
        description: 'Alerta',
        savingsAmount: 50,
        type: 'alert',
        createdAt: now,
      },
    ];
    (aiServiceClient.getFinancialInsights as jest.Mock).mockResolvedValue(insights);

    const result = await service.getAIInsights('user-1');

    expect(aiServiceClient.getFinancialInsights).toHaveBeenCalledWith('user-1');
    expect(result[0]).toMatchObject({ savingsAmount: 50, createdAt: now });
  });
});
