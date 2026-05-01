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
      };

      const mockCreated = { id: MOCK_ID, ...investmentData, startDate: new Date() };

      (prisma.investment.create as jest.Mock).mockResolvedValue(mockCreated);
      mockRequest.body = investmentData;

      await InvestmentController.create(mockRequest, mockReply);

      expect(prisma.investment.create).toHaveBeenCalled();
      expect(mockReply.status).toHaveBeenCalledWith(201);
      expect(mockReply.send).toHaveBeenCalledWith(expect.any(Object));
    });
  });

  describe('update', () => {
    it('should update investment', async () => {
      const updateData = { name: 'Updated Name' };
      const mockUpdated = { id: MOCK_ID, ...updateData, startDate: new Date() };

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
      expect(result.total_invested).toBe(300000);
      expect(result.total_current_value).toBe(370000);
      expect(result.by_type).toBeDefined();
    });

    it('should handle empty investments list', async () => {
      (prisma.investment.findMany as jest.Mock).mockResolvedValue([]);

      await InvestmentController.summary(mockRequest, mockReply);

      const result = (mockReply.send as jest.Mock).mock.calls[0][0];
      expect(result.total_invested).toBe(0);
      expect(result.count).toBe(0);
    });
  });
});
