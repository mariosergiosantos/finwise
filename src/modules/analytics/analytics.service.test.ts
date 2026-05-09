import { AnalyticsService } from './analytics.service';
import { aiAdapter } from '../../lib/ai-adapter';
import { setLogger } from '../../lib/logger-instance';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: {
      findMany: jest.fn(),
    },
    budget: {
      findMany: jest.fn(),
    },
    aiInsight: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

describe('AnalyticsService', () => {
  let service: AnalyticsService;

  beforeAll(() => {
    // Inicializa o logger para satisfazer o decorator @Logged
    const dummyLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    };
    setLogger(dummyLogger as any);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AnalyticsService();
  });

  describe('getRule503020', () => {
    it('should calculate 50-30-20 rule correctly based on transactions', async () => {
      const mockTransactions = [
        { amount: 5000, type: 'income', category: 'Salário', subCategory: null },
        { amount: 1500, type: 'expense', category: 'Moradia', subCategory: null }, // ESSENTIAL
        { amount: 500, type: 'expense', category: 'Supermercado', subCategory: null }, // ESSENTIAL
        { amount: 1000, type: 'expense', category: 'Restaurante', subCategory: null }, // LIFESTYLE
        { amount: 500, type: 'expense', category: 'Investimentos', subCategory: null }, // FINANCIAL_GOALS
        { amount: 500, type: 'expense', category: 'Desconhecida', subCategory: null }, // Default to LIFESTYLE
      ];

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockTransactions);

      const result = await service.getRule503020('user-1', 4, 2024);

      // Total Income: 5000
      // Essential: 2000 (40%)
      // Lifestyle: 1500 (30%)
      // Savings: 500 (10%)
      expect(result).toEqual({
        totalIncome: 5000,
        essentialPercent: 40,
        lifestylePercent: 30,
        savingsPercent: 10,
      });
      expect(prisma.transaction.findMany).toHaveBeenCalled();
    });

    it('should return zeros if no transactions are found', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getRule503020('user-1', 4, 2024);

      expect(result).toEqual({
        totalIncome: 0,
        essentialPercent: 0,
        lifestylePercent: 0,
        savingsPercent: 0,
      });
    });

    it('should throw an error if database query fails', async () => {
      (prisma.transaction.findMany as jest.Mock).mockRejectedValue(new Error('DB Error'));
      await expect(service.getRule503020('user-1', 4, 2024)).rejects.toThrow('DB Error');
    });

    it('should classify via subCategory when main category does not match', async () => {
      const mockTransactions = [
        { amount: 1000, type: 'income', category: 'Outro', subCategory: 'Salário' },
        // subCategory matches ESSENTIAL
        { amount: 200, type: 'expense', category: 'Misc', subCategory: 'Moradia' },
        // subCategory matches LIFESTYLE
        { amount: 100, type: 'expense', category: 'Misc', subCategory: 'Restaurante' },
        // subCategory matches FINANCIAL_GOALS
        { amount: 50, type: 'expense', category: 'Misc', subCategory: 'Investimentos' },
        // neither cat nor subCat matches — defaults to lifestyle
        { amount: 30, type: 'expense', category: 'X', subCategory: 'Y' },
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockTransactions);

      const result = await service.getRule503020('user-1', 4, 2024);

      expect(result.totalIncome).toBe(1000);
      // essential: 200
      expect(result.essentialPercent).toBe(20);
      // lifestyle: 100 + 30 = 130
      expect(result.lifestylePercent).toBe(13);
      // savings: 50
      expect(result.savingsPercent).toBe(5);
    });

    it('should return 0 percentages when totalIncome is 0', async () => {
      const mockTransactions = [
        { amount: 100, type: 'expense', category: 'Moradia', subCategory: null },
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockTransactions);

      const result = await service.getRule503020('user-1', 4, 2024);

      expect(result.totalIncome).toBe(0);
      expect(result.essentialPercent).toBe(0);
      expect(result.lifestylePercent).toBe(0);
      expect(result.savingsPercent).toBe(0);
    });
  });

  describe('getSaaSHunter', () => {
    it('should identify recurring subscriptions', async () => {
      const txs = [
        { description: 'Netflix', amount: 45.90, transactionDate: new Date('2024-04-15') },
        { description: 'Netflix', amount: 45.90, transactionDate: new Date('2024-03-16') },
        { description: 'Netflix', amount: 39.90, transactionDate: new Date('2024-02-15') }, // increased
        { description: 'Spotify', amount: 21.90, transactionDate: new Date('2024-04-10') },
        { description: 'Spotify', amount: 21.90, transactionDate: new Date('2024-04-05') }, // duplicate (less than 20 days)
        { description: 'Spotify', amount: 21.90, transactionDate: new Date('2024-03-05') }, // recurring
      ];

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);

      const result = await service.getSaaSHunter('user-1');

      expect(result).toBeDefined();
      expect(result).toContainEqual(
        expect.objectContaining({
          name: 'NETFLIX',
          status: 'increased',
          lastAmount: 45.9,
        })
      );
      expect(result).toContainEqual(
        expect.objectContaining({
          name: 'SPOTIFY',
          status: 'duplicate',
        })
      );
    });

    it('should return empty result when no transactions found', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      const result = await service.getSaaSHunter('user-1');
      expect(result).toEqual([]);
    });

    it('should skip entries with empty description', async () => {
      const txs = [
        { description: '!!!', amount: 20, transactionDate: new Date('2024-04-15') },
        { description: '!!!', amount: 20, transactionDate: new Date('2024-03-15') },
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);
      const result = await service.getSaaSHunter('user-1');
      expect(result).toEqual([]);
    });

    it('should skip groups with fewer than 2 occurrences', async () => {
      const txs = [
        { description: 'OnlyOnce', amount: 10, transactionDate: new Date('2024-04-15') },
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);
      const result = await service.getSaaSHunter('user-1');
      expect(result).toEqual([]);
    });

    it('should mark active status when subscription is regular without duplicate/increase', async () => {
      const txs = [
        { description: 'Disney', amount: 30, transactionDate: new Date('2024-04-05') },
        { description: 'Disney', amount: 30, transactionDate: new Date('2024-03-06') }, // ~30 days, same amount
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);
      const result = await service.getSaaSHunter('user-1');
      expect(result).toContainEqual(
        expect.objectContaining({ name: 'DISNEY', status: 'active' })
      );
    });

    it('should handle intervals > 35 days without counting as recurring', async () => {
      const txs = [
        { description: 'Annual', amount: 120, transactionDate: new Date('2024-04-01') },
        { description: 'Annual', amount: 120, transactionDate: new Date('2024-01-01') }, // ~90 days apart
      ];
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(txs);
      const result = await service.getSaaSHunter('user-1');
      // Not a monthly subscription -> recurringCount stays 0 -> not included
      expect(result).toEqual([]);
    });
  });

  describe('getBudgetVariance', () => {
    it('should calculate variance correctly', async () => {
      const mockBudgets = [
        { category: 'Moradia', monthlyLimit: 2000 },
        { category: 'Lazer', monthlyLimit: 500 },
      ];

      const mockExpenses = [
        { category: 'Moradia', amount: 1800 },
        { category: 'Lazer', amount: 600 }, // over budget
      ];

      (prisma.budget.findMany as jest.Mock).mockResolvedValue(mockBudgets);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockExpenses);

      const result = await service.getBudgetVariance('user-1', 4, 2024);

      expect(result).toHaveLength(2);

      const moradia = result.find(r => r.category === 'Moradia');
      expect(moradia).toEqual(expect.objectContaining({
        budgetLimit: 2000,
        actualSpent: 1800,
        remaining: 200,
        isOverBudget: false,
      }));

      const lazer = result.find(r => r.category === 'Lazer');
      expect(lazer).toEqual(expect.objectContaining({
        budgetLimit: 500,
        actualSpent: 600,
        remaining: -100,
        isOverBudget: true,
      }));
    });

    it('should return variancePercentage of 0 when monthlyLimit is 0', async () => {
      const mockBudgets = [{ category: 'Misc', monthlyLimit: 0 }];
      (prisma.budget.findMany as jest.Mock).mockResolvedValue(mockBudgets);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ category: 'Misc', amount: 50 }]);

      const result = await service.getBudgetVariance('user-1', 4, 2024);

      expect(result[0].variancePercentage).toBe(0);
    });

    it('should handle category without expenses (uses 0 as default)', async () => {
      const mockBudgets = [{ category: 'NeverSpent', monthlyLimit: 1000 }];
      (prisma.budget.findMany as jest.Mock).mockResolvedValue(mockBudgets);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getBudgetVariance('user-1', 4, 2024);

      expect(result[0].actualSpent).toBe(0);
      expect(result[0].remaining).toBe(1000);
      expect(result[0].isOverBudget).toBe(false);
    });
  });

  describe('generateAIInsights', () => {
    it('should generate and persist AI insights', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.aiInsight.findMany as jest.Mock).mockResolvedValue([
        { id: 'insight-1', savingsAmount: 100, createdAt: new Date() }
      ]);
      (prisma.aiInsight.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.aiInsight.createMany as jest.Mock).mockResolvedValue({ count: 1 });

      // AI Adapter mock response
      const mockAiResponse = `\`\`\`json
[
  {
    "title": "Corte gastos com Lazer",
    "description": "Você gastou mais que o estipulado.",
    "savingsAmount": 100,
    "type": "alert"
  }
]\`\`\``;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockAiResponse, provider: 'gemini' });

      const result = await service.generateAIInsights('user-1');

      expect(aiAdapter.generate).toHaveBeenCalled();
      expect(result).toEqual([
        expect.objectContaining({ id: 'insight-1', savingsAmount: 100 })
      ]);
    });

    it('should use default savingsAmount=0 and type=tip when not provided', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      const mockAiResponse = `[{"title":"Dica","description":"Uma dica útil"}]`;
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: mockAiResponse, provider: 'gemini' });

      (prisma.aiInsight.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
      (prisma.aiInsight.createMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.aiInsight.findMany as jest.Mock).mockResolvedValue([
        { id: 'new-1', savingsAmount: 0, type: 'tip', createdAt: new Date() }
      ]);

      const result = await service.generateAIInsights('user-1');

      const createManyCall = (prisma.aiInsight.createMany as jest.Mock).mock.calls[0][0];
      expect(createManyCall.data[0].savingsAmount).toBe(0);
      expect(createManyCall.data[0].type).toBe('tip');
    });

    it('should throw an error on AI failure', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI Failed'));

      await expect(service.generateAIInsights('user-1')).rejects.toThrow('Falha ao gerar insights com IA');
    });

    it('should throw an error when JSON parse fails', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (aiAdapter.generate as jest.Mock).mockResolvedValueOnce({ text: 'invalid json {{{', provider: 'gemini' });

      await expect(service.generateAIInsights('user-1')).rejects.toThrow('Falha ao gerar insights com IA');
    });
  });

  describe('getBudgetSpending', () => {
    it('should return spending grouped by category', async () => {
      const mockExpenses = [
        { category: 'Moradia', amount: 1800 },
        { category: 'Moradia', amount: 200 },
        { category: 'Lazer', amount: 300 },
      ];

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue(mockExpenses);

      const result = await service.getBudgetSpending('user-1', 4, 2024);

      expect(result).toEqual({ Moradia: 2000, Lazer: 300 });
    });

    it('should return empty object when no expenses exist', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getBudgetSpending('user-1', 4, 2024);

      expect(result).toEqual({});
    });
  });

  describe('getSummary', () => {
    it('should return cash flow for last 6 months', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: 5000, type: 'income' },
        { amount: 2000, type: 'expense' },
      ]);

      const result = await service.getSummary('user-1');

      expect(result).toHaveLength(6);
      expect(result[0]).toHaveProperty('month');
      expect(result[0]).toHaveProperty('income');
      expect(result[0]).toHaveProperty('expenses');
      expect(result[5].income).toBe(5000);
      expect(result[5].expenses).toBe(2000);
    });

    it('should handle months with no transactions', async () => {
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.getSummary('user-1');

      expect(result).toHaveLength(6);
      result.forEach(month => {
        expect(month.income).toBe(0);
        expect(month.expenses).toBe(0);
      });
    });
  });

  describe('getAIInsights', () => {
    it('should return persisted insights', async () => {
      const mockInsights = [
        { id: '1', title: 'Insight 1', savingsAmount: 0, createdAt: new Date() }
      ];
      (prisma.aiInsight.findMany as jest.Mock).mockResolvedValue(mockInsights);

      const result = await service.getAIInsights('user-1');

      expect(prisma.aiInsight.findMany).toHaveBeenCalled();
      expect(result).toEqual([
        expect.objectContaining({ id: '1', title: 'Insight 1', savingsAmount: 0 })
      ]);
    });
  });
});
