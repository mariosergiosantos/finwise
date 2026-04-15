import { AnalyticsService } from './analytics.service';
import { createMockSupabase, MockSupabaseClient } from '../../test/mocks/supabase.mock';
import { aiAdapter } from '../../lib/ai-adapter';
import { setLogger } from '../../lib/logger-instance';

jest.mock('../../lib/supabase', () => ({
  supabase: jest.requireActual('../../lib/supabase').supabase,
  getUserSupabase: jest.fn(),
}));

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

import { getUserSupabase } from '../../lib/supabase';

describe('AnalyticsService', () => {
  let service: AnalyticsService;
  let mockSupabase: MockSupabaseClient;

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
    mockSupabase = createMockSupabase();
    (getUserSupabase as jest.Mock).mockReturnValue(mockSupabase);
    service = new AnalyticsService();
  });

  describe('getRule503020', () => {
    it('should calculate 50-30-20 rule correctly based on transactions', async () => {
      const mockTransactions = [
        { amount: '5000', type: 'income', category: 'Salário' },
        { amount: '1500', type: 'expense', category: 'Moradia' }, // ESSENTIAL
        { amount: '500', type: 'expense', category: 'Supermercado' }, // ESSENTIAL
        { amount: '1000', type: 'expense', category: 'Restaurante' }, // LIFESTYLE
        { amount: '500', type: 'expense', category: 'Investimentos' }, // FINANCIAL_GOALS
        { amount: '500', type: 'expense', category: 'Desconhecida' }, // Default to LIFESTYLE
      ];

      mockSupabase.response = { data: mockTransactions, error: null };

      const result = await service.getRule503020('user-1', 4, 2024, 'token');

      // Total Income: 5000
      // Essential: 2000 (40%)
      // Lifestyle: 1500 (30%)
      // Savings: 500 (10%)
      expect(result).toEqual({
        total_income: 5000,
        essential_percent: 40,
        lifestyle_percent: 30,
        savings_percent: 10,
      });
      expect(mockSupabase.from).toHaveBeenCalledWith('transactions');
    });

    it('should return zeros if no transactions are found', async () => {
      mockSupabase.response = { data: [], error: null };

      const result = await service.getRule503020('user-1', 4, 2024, 'token');

      expect(result).toEqual({
        total_income: 0,
        essential_percent: 0,
        lifestyle_percent: 0,
        savings_percent: 0,
      });
    });

    it('should throw an error if database query fails', async () => {
      mockSupabase.response = { data: null, error: new Error('DB Error') };
      await expect(service.getRule503020('user-1', 4, 2024, 'token')).rejects.toThrow('DB Error');
    });
  });

  describe('getSaaSHunter', () => {
    it('should identify recurring subscriptions', async () => {
      const txs = [
        { description: 'Netflix', amount: '45.90', transaction_date: '2024-04-15' },
        { description: 'Netflix', amount: '45.90', transaction_date: '2024-03-16' },
        { description: 'Netflix', amount: '39.90', transaction_date: '2024-02-15' }, // increased
        { description: 'Spotify', amount: '21.90', transaction_date: '2024-04-10' },
        { description: 'Spotify', amount: '21.90', transaction_date: '2024-04-05' }, // duplicate (less than 20 days)
        { description: 'Spotify', amount: '21.90', transaction_date: '2024-03-05' }, // recurring
      ];

      mockSupabase.response = { data: txs, error: null };

      const result = await service.getSaaSHunter('user-1', 'token');

      expect(result).toBeDefined();
      expect(result).toContainEqual(
        expect.objectContaining({
          name: 'NETFLIX',
          status: 'increased',
          last_amount: 45.9,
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
        { category: 'Moradia', monthly_limit: '2000' },
        { category: 'Lazer', monthly_limit: '500' },
      ];
      
      const mockExpenses = [
        { category: 'Moradia', amount: '1800' },
        { category: 'Lazer', amount: '600' }, // over budget
      ];

      // Primeira chamada: budgets. Segunda chamada: transactions.
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'budgets') {
          mockSupabase.response = { data: mockBudgets, error: null };
        } else if (table === 'transactions') {
          mockSupabase.response = { data: mockExpenses, error: null };
        }
        return mockSupabase;
      });

      const result = await service.getBudgetVariance('user-1', 4, 2024, 'token');

      expect(result).toHaveLength(2);
      
      const moradia = result.find(r => r.category === 'Moradia');
      expect(moradia).toEqual(expect.objectContaining({
        budget_limit: 2000,
        actual_spent: 1800,
        remaining: 200,
        is_over_budget: false,
      }));

      const lazer = result.find(r => r.category === 'Lazer');
      expect(lazer).toEqual(expect.objectContaining({
        budget_limit: 500,
        actual_spent: 600,
        remaining: -100,
        is_over_budget: true,
      }));
    });
  });

  describe('generateAIInsights', () => {
    it('should generate and persist AI insights', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);
      
      // select the recent transactions
      mockSupabase.from.mockImplementation((table: string) => {
        if (table === 'ai_insights') {
          mockSupabase.response = { data: [{ id: 'insight-1' }], error: null };
        }
        return mockSupabase;
      });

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

      // Mock database operations for persisting insights
      mockSupabase.delete.mockReturnThis();

      const result = await service.generateAIInsights('user-1', 'token');

      expect(aiAdapter.generate).toHaveBeenCalled();
      expect(result).toEqual([{ id: 'insight-1' }]);
    });

    it('should throw an error on AI failure', async () => {
      jest.spyOn(service, 'getRule503020').mockResolvedValueOnce({} as any);
      jest.spyOn(service, 'getSaaSHunter').mockResolvedValueOnce([] as any);
      jest.spyOn(service, 'getBudgetVariance').mockResolvedValueOnce([] as any);

      (aiAdapter.generate as jest.Mock).mockRejectedValueOnce(new Error('AI Failed'));

      await expect(service.generateAIInsights('user-1', 'token')).rejects.toThrow('Falha ao gerar insights com IA');
    });
  });

  describe('getAIInsights', () => {
    it('should return persisted insights', async () => {
      const mockInsights = [{ id: '1', title: 'Insight 1' }];
      mockSupabase.response = { data: mockInsights, error: null };

      const result = await service.getAIInsights('user-1', 'token');

      expect(mockSupabase.from).toHaveBeenCalledWith('ai_insights');
      expect(result).toEqual(mockInsights);
    });
  });
});
