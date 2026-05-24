import { BudgetController } from './budget.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
  },
}));

jest.mock('../subscriptions/subscription.service', () => ({
  subscriptionService: {
    getFeatureLimit: jest.fn(),
  },
}));

import { subscriptionService } from '../subscriptions/subscription.service';

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_CAT_ID = 'a1000000-0000-4000-8000-000000000003';

describe('BudgetController', () => {
  let mockRequest: any;
  let mockReply: any;

  beforeEach(() => {
    jest.clearAllMocks();
    mockRequest = createMockRequest();
    mockReply = createMockReply();
    // Por padrão: budget não existe ainda (criação) e limite ilimitado (undefined = não bloqueado por plano)
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
    (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
  });

  describe('list', () => {
    it('should return all budgets for the user', async () => {
      const mockBudgets = [
        { id: MOCK_ID, categoryId: MOCK_CAT_ID, category: { id: MOCK_CAT_ID, name: 'Moradia' }, monthlyLimit: 2000, userId: 'user-1' },
        { id: MOCK_ID, categoryId: MOCK_CAT_ID, category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' }, monthlyLimit: 500, userId: 'user-1' },
      ];

      (prisma.budget.findMany as jest.Mock).mockResolvedValue(mockBudgets);

      await BudgetController.list(mockRequest, mockReply);

      expect(prisma.budget.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { category: { name: 'asc' } },
        include: { category: true },
      });
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ category: expect.objectContaining({ name: 'Moradia' }), monthlyLimit: 2000 }),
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
      const budgetData = { categoryId: MOCK_CAT_ID, monthlyLimit: 2000 };
      const mockBudget = {
        id: MOCK_ID, categoryId: MOCK_CAT_ID, monthlyLimit: 2000,
        category: { id: MOCK_CAT_ID, name: 'Moradia' },
        userId: 'user-1', month: 5, year: 2026,
      };

      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            userId_categoryId_month_year: {
              userId: 'user-1',
              categoryId: MOCK_CAT_ID,
              month: expect.any(Number),
              year: expect.any(Number),
            },
          },
          update: expect.objectContaining({ monthlyLimit: 2000 }),
          create: expect.objectContaining({
            userId: 'user-1',
            categoryId: MOCK_CAT_ID,
            monthlyLimit: 2000,
            month: expect.any(Number),
            year: expect.any(Number),
          }),
          include: { category: true },
        })
      );
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: MOCK_CAT_ID, monthlyLimit: 2000 })
      );
    });

    it('returns 402 when new budget would exceed plan limit', async () => {
      mockRequest.body = { categoryId: MOCK_CAT_ID, monthlyLimit: 500 };
      // budget does not exist yet → triggers creation path
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      // plan limit is 3 budgets
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      // user already has 3 budgets → at limit
      (prisma.budget.count as jest.Mock).mockResolvedValue(3);

      await BudgetController.upsert(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(402);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          featureKey: 'budgets_active',
          limit: 3,
          current: 3,
        })
      );
      expect(prisma.budget.upsert).not.toHaveBeenCalled();
    });

    it('allows creation when count is below plan limit', async () => {
      mockRequest.body = { categoryId: MOCK_CAT_ID, monthlyLimit: 500 };
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      (prisma.budget.count as jest.Mock).mockResolvedValue(2); // below limit of 3
      const mockBudget = {
        id: MOCK_ID, categoryId: MOCK_CAT_ID, monthlyLimit: 500,
        category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' },
        userId: 'user-1', month: 5, year: 2026,
      };
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ categoryId: MOCK_CAT_ID }));
    });

    it('skips limit check when updating an existing budget', async () => {
      mockRequest.body = { categoryId: MOCK_CAT_ID, monthlyLimit: 1500 };
      // budget already exists → update path, no limit check
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      const mockBudget = {
        id: MOCK_ID, categoryId: MOCK_CAT_ID, monthlyLimit: 1500,
        category: { id: MOCK_CAT_ID, name: 'Moradia' },
        userId: 'user-1', month: 5, year: 2026,
      };
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.count).not.toHaveBeenCalled();
      expect(prisma.budget.upsert).toHaveBeenCalled();
    });

    it('should upsert with optional month and year', async () => {
      const budgetData = { categoryId: MOCK_CAT_ID, monthlyLimit: 500, month: 5, year: 2026 };
      const mockBudget = {
        id: MOCK_ID, ...budgetData, userId: 'user-1',
        category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' },
      };

      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(prisma.budget.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            userId_categoryId_month_year: expect.objectContaining({ month: 5, year: 2026 }),
          }),
          update: expect.objectContaining({ monthlyLimit: 500 }),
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
