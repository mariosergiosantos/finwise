import { AnalyticsController } from './analytics.controller';
import { createMockSupabase, MockSupabaseClient } from '../../test/mocks/supabase.mock';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

const mockAnalyticsService = {
  getRule503020: jest.fn(),
  getSaaSHunter: jest.fn(),
  getBudgetVariance: jest.fn(),
  generateAIInsights: jest.fn(),
  getAIInsights: jest.fn(),
};

jest.mock('../../lib/supabase', () => ({
  supabase: jest.requireActual('../../lib/supabase').supabase,
  getUserSupabase: jest.fn(),
}));

jest.mock('./analytics.service', () => ({
  AnalyticsService: jest.fn().mockImplementation(() => mockAnalyticsService),
}));

import { getUserSupabase } from '../../lib/supabase';

describe('AnalyticsController', () => {
  let mockSupabase: MockSupabaseClient;
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSupabase = createMockSupabase();
    (getUserSupabase as jest.Mock).mockReturnValue(mockSupabase);

    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('getFinancialRule', () => {
    it('should return 50-30-20 rule analysis', async () => {
      const mockService = mockAnalyticsService;
      mockService.getRule503020.mockResolvedValue({
        total_income: 5000,
        essential_percent: 50,
        lifestyle_percent: 30,
        savings_percent: 20,
      });

      mockRequest.query = { month: '1', year: '2024' };

      await AnalyticsController.getFinancialRule(mockRequest, mockReply);

      expect(mockService.getRule503020).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        total_income: 5000,
        essential_percent: 50,
        lifestyle_percent: 30,
        savings_percent: 20,
      });
    });

    it('should use current month/year when not provided', async () => {
      const mockService = mockAnalyticsService;
      mockService.getRule503020.mockResolvedValue({
        total_income: 3000,
        essential_percent: 60,
        lifestyle_percent: 25,
        savings_percent: 15,
      });

      mockRequest.query = {};

      await AnalyticsController.getFinancialRule(mockRequest, mockReply);

      expect(mockService.getRule503020).toHaveBeenCalled();
    });
  });

  describe('getSubscriptions', () => {
    it('should return recurring subscriptions', async () => {
      const mockService = mockAnalyticsService;
      mockService.getSaaSHunter.mockResolvedValue([
        {
          name: 'NETFLIX.COM',
          last_amount: 5590,
          next_expected_date: '2024-02-15',
          status: 'active',
        },
      ]);

      await AnalyticsController.getSubscriptions(mockRequest, mockReply);

      expect(mockService.getSaaSHunter).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'NETFLIX.COM' }),
      ]);
    });
  });

  describe('getBudgetVariance', () => {
    it('should return budget vs actual analysis', async () => {
      const mockService = mockAnalyticsService;
      mockService.getBudgetVariance.mockResolvedValue([
        {
          category: 'Food',
          budget_limit: 1000,
          actual_spent: 850,
          remaining: 150,
          variance_amount: 150,
          variance_percentage: 85,
          is_over_budget: false,
        },
      ]);

      mockRequest.query = { month: '1', year: '2024' };

      await AnalyticsController.getBudgetVariance(mockRequest, mockReply);

      expect(mockService.getBudgetVariance).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ category: 'Food' }),
      ]);
    });
  });

  describe('getInsights', () => {
    it('should return AI insights from database', async () => {
      const mockService = mockAnalyticsService;
      mockService.getAIInsights.mockResolvedValue([
        {
          id: '1',
          title: 'Reduce dining out',
          description: 'You spent $500 on restaurants',
          savings_amount: 200,
          type: 'saving',
        },
      ]);

      await AnalyticsController.getInsights(mockRequest, mockReply);

      expect(mockService.getAIInsights).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ title: 'Reduce dining out' }),
      ]);
    });

    it('should return 500 when database query fails', async () => {
      const mockService = mockAnalyticsService;
      mockService.getAIInsights.mockRejectedValue(new Error('Database error'));

      await AnalyticsController.getInsights(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error fetching AI insights' });
    });
  });

  describe('generateInsights', () => {
    it('should generate and return new AI insights', async () => {
      const mockService = mockAnalyticsService;
      mockService.generateAIInsights.mockResolvedValue([
        {
          id: '1',
          title: 'New Insight',
          description: 'Generated insight',
          savings_amount: 100,
          type: 'tip',
        },
      ]);

      await AnalyticsController.generateInsights(mockRequest, mockReply);

      expect(mockService.generateAIInsights).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ title: 'New Insight' }),
      ]);
    });

    it('should return 500 when AI generation fails', async () => {
      const mockService = mockAnalyticsService;
      mockService.generateAIInsights.mockRejectedValue(new Error('AI service unavailable'));

      await AnalyticsController.generateInsights(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error generating AI insights' });
    });
  });
});
