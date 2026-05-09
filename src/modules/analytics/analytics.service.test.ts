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
        { amount: 5000, type: 'income', category: 'Salário' },
        { amount: 1500, type: 'expense', category: 'Moradia' }, // ESSENTIAL
        { amount: 500, type: 'expense', category: 'Supermercado' }, // ESSENTIAL
        { amount: 1000, type: 'expense', category: 'Restaurante' }, // LIFESTYLE
        { amount: 500, type: 'expense', category: 'Investimentos' }, // FINANCIAL_GOALS
        { amount: 500, type: 'expense', category: 'Desconhecida' }, // Default to LIFESTYLE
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

    it('should throw an error on AI failure', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI Failed'));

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
