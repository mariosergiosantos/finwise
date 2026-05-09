import { InvestmentController } from './investment.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_ID_2 = '550e8400-e29b-41d4-a716-446655440001';
const MOCK_ID_999 = '550e8400-e29b-41d4-a716-446655440999';

describe('InvestmentController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return paginated investments list', async () => {
      const mockData = [
        { id: MOCK_ID, name: 'Investment 1', amount: 1000, startDate: new Date(), type: 'fixed_income' },
        { id: MOCK_ID_2, name: 'Investment 2', amount: 2000, startDate: new Date(), type: 'variable_income' },
      ];

      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);
      (prisma.investment.count as jest.Mock).mockResolvedValue(2);
      mockRequest.query = { page: '1', limit: '10' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(prisma.investment.findMany).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith({
        data: expect.any(Array),
        meta: { page: 1, limit: 10, total: 2 },
      });
    });

    it('should filter by type when provided', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', type: 'fixed_income' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(prisma.investment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'fixed_income' })
        })
      );
    });

    it('should filter by status when provided', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);
      (prisma.investment.count as jest.Mock).mockResolvedValue(0);
      mockRequest.query = { page: '1', limit: '10', status: 'active' };

      await InvestmentController.list(mockRequest, mockReply);

      expect(prisma.investment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ status: 'active' })
        })
      );
    });
  });

  describe('getById', () => {
    it('should return investment by id', async () => {
      const mockInvestment = { id: MOCK_ID, name: 'Investment 1', amount: 1000, startDate: new Date() };

      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(mockInvestment);
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.getById(mockRequest, mockReply);

      expect(prisma.investment.findUnique).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should return 404 when investment not found', async () => {
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(null);
      mockRequest.params = { id: MOCK_ID_999 };

      await InvestmentController.getById(mockRequest, mockReply);
      expect(mockReply.status).toHaveBeenCalledWith(404);
    });
  });

  describe('create', () => {
    it('should create new investment', async () => {
      const investmentData = {
        name: 'New Investment',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 5000,
        start_date: '2026-01-01',
        end_date: '2027-01-01',
        current_value: 5200,
      };

      const mockCreated = {
        id: MOCK_ID, name: 'New Investment', type: 'fixed_income', institution: 'Bank',
        amount: 5000, currentValue: 5200, startDate: new Date('2026-01-01'),
        endDate: new Date('2027-01-01'), rate: null, rateType: null, status: 'active', description: null
      };

      (prisma.investment.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(prisma.investment.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should create investment using amount as currentValue when current_value not provided', async () => {
      const investmentData = {
        name: 'No Current Value',
        type: 'fixed_income',
        institution: 'Bank',
        amount: 3000,
      };

      const mockCreated = {
        id: MOCK_ID, name: 'No Current Value', type: 'fixed_income', institution: 'Bank',
        amount: 3000, currentValue: 3000, startDate: new Date(), endDate: null,
        rate: null, rateType: null, status: 'active', description: null
      };

      (prisma.investment.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(prisma.investment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ currentValue: 3000 })
        })
      );
    });
  });

  describe('update', () => {
    it('should update investment', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated Name', type: 'fixed_income', institution: 'Bank',
        amount: 5000, currentValue: 5200, startDate: new Date(), endDate: null,
        rate: null, rateType: null, status: 'active', description: null
      };

      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(mockUpdated);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = updateData;

      await InvestmentController.update(mockRequest, mockReply);

      expect(prisma.investment.updateMany).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });

    it('should return 404 when updating non-existent investment', async () => {
      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 0 });
      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated Name' };

      await InvestmentController.update(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });

    it('should pass start_date and end_date to updateMany when provided', async () => {
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated', type: 'fixed_income', institution: 'Bank',
        amount: 5000, currentValue: 5500, startDate: new Date('2026-01-01'),
        endDate: new Date('2027-01-01'), rate: null, rateType: null, status: 'active', description: null
      };

      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(mockUpdated);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated', start_date: '2026-01-01', end_date: '2027-01-01', current_value: 5500 };

      await InvestmentController.update(mockRequest, mockReply);

      const updateCall = (prisma.investment.updateMany as jest.Mock).mock.calls[0][0];
      expect(updateCall.data.startDate).toBeDefined();
      expect(updateCall.data.endDate).toBeDefined();
      expect(updateCall.data.currentValue).toBe(5500);
    });

    it('should map optional fields (endDate, rateType) from findUnique result', async () => {
      const mockUpdated = {
        id: MOCK_ID, name: 'Updated', type: 'fixed_income', institution: 'Bank',
        amount: 5000, currentValue: null, startDate: new Date(), endDate: new Date(),
        rate: 5.0, rateType: 'prefixed', status: 'active', description: null
      };

      (prisma.investment.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
      (prisma.investment.findUnique as jest.Mock).mockResolvedValue(mockUpdated);

      mockRequest.params = { id: MOCK_ID };
      mockRequest.body = { name: 'Updated' };

      await InvestmentController.update(mockRequest, mockReply);

      const sent = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(sent.end_date).toBeDefined();
      expect(sent.rate_type).toBe('prefixed');
      // currentValue is null, so Number(null) = 0
      expect(sent.amount).toBe(5000);
    });
  });

  describe('delete', () => {
    it('should delete investment', async () => {
      (prisma.investment.deleteMany as jest.Mock).mockResolvedValue({ count: 1 });
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.delete(mockRequest, mockReply);

      expect(prisma.investment.deleteMany).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(204);
    });

    it('should return 404 when deleting non-existent investment', async () => {
      (prisma.investment.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
      mockRequest.params = { id: MOCK_ID };

      await InvestmentController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
    });
  });

  describe('summary', () => {
    it('should return investments summary', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1200, type: 'fixed_income', status: 'active' },
        { amount: 2000, currentValue: 2500, type: 'variable_income', status: 'active' },
      ];

      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      await InvestmentController.summary(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalled();
      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalInvested).toBe(3000);
      expect(result.totalCurrentValue).toBe(3700);
      expect(result.byType).toBeDefined();
    });

    it('should handle empty investments list', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalInvested).toBe(0);
      expect(result.count).toBe(0);
    });

    it('should fall back to amount when currentValue is null', async () => {
      const mockData = [
        { amount: 1000, currentValue: null, type: 'fixed_income', status: 'active' },
      ];

      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.totalInvested).toBe(1000);
      expect(result.totalCurrentValue).toBe(1000); // falls back to amount
      expect(result.totalReturns).toBe(0);
      expect(result.returnPercentage).toBe(0);
    });

    it('should calculate return percentage of 0 when totalInvested is 0', async () => {
      const mockData = [
        { amount: 0, currentValue: 0, type: 'fixed_income', status: 'active' },
      ];

      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.returnPercentage).toBe(0);
    });

    it('should group byType across multiple investments of the same type', async () => {
      const mockData = [
        { amount: 1000, currentValue: 1100, type: 'fixed_income', status: 'active' },
        { amount: 2000, currentValue: 2200, type: 'fixed_income', status: 'active' },
        { amount: 500, currentValue: 600, type: 'variable_income', status: 'active' },
      ];

      (prisma.investment.findMany as jest.Mock).mockResolvedValue(mockData);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.byType.fixed_income.invested).toBe(3000);
      expect(result.byType.fixed_income.current).toBe(3300);
      expect(result.byType.variable_income.invested).toBe(500);
    });
  });
});
