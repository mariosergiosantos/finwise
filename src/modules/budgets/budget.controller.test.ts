import { BudgetController } from './budget.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';

describe('BudgetController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
  });

  describe('list', () => {
    it('should return all budgets for the user', async () => {
      const mockBudgets = [
        { id: MOCK_ID, category: 'Moradia', monthlyLimit: 2000, userId: 'user-1' },
        { id: MOCK_ID, category: 'Lazer', monthlyLimit: 500, userId: 'user-1' },
      ];

      (prisma.budget.findMany as jest.Mock).mockResolvedValue(mockBudgets);

      await BudgetController.list(mockRequest, mockReply);

      expect(prisma.budget.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { category: 'asc' },
      });
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ category: 'Moradia', monthlyLimit: 2000 }),
        ])
      );
    });

    it('should return empty array when no budgets exist', async () => {
      (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);

      await BudgetController.list(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  describe('upsert', () => {
    it('should create or update a budget', async () => {
      const budgetData = { category: 'Moradia', monthlyLimit: 2000 };
      const mockBudget = { id: MOCK_ID, ...budgetData, userId: 'user-1', month: null, year: null };

      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId_category: { userId: 'user-1', category: 'Moradia' } },
          update: expect.objectContaining({ monthlyLimit: 2000 }),
          create: expect.objectContaining({ userId: 'user-1', category: 'Moradia', monthlyLimit: 2000 }),
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'Moradia', monthlyLimit: 2000 })
      );
    });

    it('should upsert with optional month and year', async () => {
      const budgetData = { category: 'Lazer', monthlyLimit: 500, month: 5, year: 2026 };
      const mockBudget = { id: MOCK_ID, ...budgetData, userId: 'user-1' };

      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ monthlyLimit: 500, month: 5, year: 2026 }),
          create: expect.objectContaining({ month: 5, year: 2026 }),
        })
      );
    });
  });

  describe('delete', () => {
    it('should delete a budget and return 204', async () => {
      (prisma.budget.delete as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      mockRequest.params = { id: MOCK_ID };

      await BudgetController.delete(mockRequest, mockReply);

      expect(prisma.budget.delete).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: 'user-1' },
      });
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });
  });
});
