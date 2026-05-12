import { AnalyticsController } from './analytics.controller';

import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

const mockAnalyticsService = {
  getRule503020: jest.fn(),
  getSaaSHunter: jest.fn(),
  getBudgetVariance: jest.fn(),
  getBudgetSpending: jest.fn(),
  getSummary: jest.fn(),
  generateAIInsights: jest.fn(),
  getAIInsights: jest.fn(),
  getOverview: jest.fn(),
};

jest.mock('./analytics.service', () => ({
  AnalyticsService: jest.fn().mockImplementation(() => mockAnalyticsService),
}));

describe('AnalyticsController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();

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
        totalIncome: 3000,
        essentialPercent: 60,
        lifestylePercent: 25,
        savingsPercent: 15,
      });

      mockRequest.query = {};

      await AnalyticsController.getFinancialRule(mockRequest, mockReply);

      expect(mockService.getRule503020).toHaveBeenCalled();
    });

    it('should return 500 on service error', async () => {
      mockAnalyticsService.getRule503020.mockRejectedValue(new Error('DB error'));

      await AnalyticsController.getFinancialRule(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error calculating 50-30-20 rule' });
    });
  });

  describe('getSubscriptions', () => {
    it('should return recurring subscriptions', async () => {
      const mockService = mockAnalyticsService;
      mockService.getSaaSHunter.mockResolvedValue([
        {
          name: 'NETFLIX.COM',
          lastAmount: 5590,
          nextExpectedDate: '2024-02-15',
          status: 'active',
        },
      ]);

      await AnalyticsController.getSubscriptions(mockRequest, mockReply);

      expect(mockService.getSaaSHunter).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ name: 'NETFLIX.COM' }),
      ]);
    });

    it('should return 500 on service error', async () => {
      mockAnalyticsService.getSaaSHunter.mockRejectedValue(new Error('fail'));

      await AnalyticsController.getSubscriptions(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error identifying active subscriptions' });
    });
  });

  describe('getBudgetVariance', () => {
    it('should return budget vs actual analysis', async () => {
      const mockService = mockAnalyticsService;
      mockService.getBudgetVariance.mockResolvedValue([
        {
          category: 'Food',
          budgetLimit: 1000,
          actualSpent: 850,
          remaining: 150,
          varianceAmount: 150,
          variancePercentage: 85,
          isOverBudget: false,
        },
      ]);

      mockRequest.query = { month: '1', year: '2024' };

      await AnalyticsController.getBudgetVariance(mockRequest, mockReply);

      expect(mockService.getBudgetVariance).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith([
        expect.objectContaining({ category: 'Food' }),
      ]);
    });

    it('should return 500 on service error', async () => {
      mockAnalyticsService.getBudgetVariance.mockRejectedValue(new Error('fail'));

      await AnalyticsController.getBudgetVariance(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error calculating budget variance' });
    });
  });

  describe('getBudgetSpending', () => {
    it('should return spending per category', async () => {
      const mockResult = { Moradia: 1800, Lazer: 300 };
      mockAnalyticsService.getBudgetSpending.mockResolvedValue(mockResult);
      mockRequest.query = { month: '5', year: '2026' };

      await AnalyticsController.getBudgetSpending(mockRequest, mockReply);

      expect(mockAnalyticsService.getBudgetSpending).toHaveBeenCalledWith('user-1', 5, 2026);
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });

    it('should return 500 on service error', async () => {
      mockAnalyticsService.getBudgetSpending.mockRejectedValue(new Error('fail'));

      await AnalyticsController.getBudgetSpending(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error fetching budget spending' });
    });
  });

  describe('getSummary', () => {
    it('should return cash flow summary for last 6 months', async () => {
      const mockResult = [{ month: 'Mai', income: 5000, expenses: 3000 }];
      mockAnalyticsService.getSummary.mockResolvedValue(mockResult);

      await AnalyticsController.getSummary(mockRequest, mockReply);

      expect(mockAnalyticsService.getSummary).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });

    it('should return 500 on service error', async () => {
      mockAnalyticsService.getSummary.mockRejectedValue(new Error('fail'));

      await AnalyticsController.getSummary(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error fetching analytics summary' });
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

  describe('getOverview', () => {
    it('should return consolidated analytics overview', async () => {
      const mockResult = {
        period: { month: 5, year: 2026 },
        totalSpent: 850,
        totalIncome: 1000,
        healthGoal: { status: 'excellent', score: 100 },
      };
      mockAnalyticsService.getOverview.mockResolvedValue(mockResult);
      mockRequest.query = { month: '5', year: '2026' };

      await AnalyticsController.getOverview(mockRequest, mockReply);

      expect(mockAnalyticsService.getOverview).toHaveBeenCalledWith('user-1', 5, 2026);
      expect(mockReply.send).toHaveBeenCalledWith(mockResult);
    });

    it('should return 500 when overview generation fails', async () => {
      mockAnalyticsService.getOverview.mockRejectedValue(new Error('overview failure'));
      mockRequest.query = { month: '5', year: '2026' };

      await AnalyticsController.getOverview(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(500);
      expect(mockReply.send).toHaveBeenCalledWith({ message: 'Error fetching analytics overview' });
    });
  });
});
