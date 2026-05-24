import { BudgetController } from './budget.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('./budget.service', () => ({
  budgetService: {
    list: jest.fn(),
    upsert: jest.fn(),
    delete: jest.fn(),
  },
}));

import { budgetService } from './budget.service';

const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_CAT_ID = 'a1000000-0000-4000-8000-000000000003';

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
        { id: MOCK_ID, categoryId: MOCK_CAT_ID, category: { id: MOCK_CAT_ID, name: 'Moradia' }, monthlyLimit: 2000, userId: 'user-1', month: 5, year: 2026 },
        { id: MOCK_ID, categoryId: MOCK_CAT_ID, category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' }, monthlyLimit: 500, userId: 'user-1', month: 5, year: 2026 },
      ];
      (budgetService.list as jest.Mock).mockResolvedValue(mockBudgets);

      await BudgetController.list(mockRequest, mockReply);

      expect(budgetService.list).toHaveBeenCalledWith('user-1');
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.arrayContaining([
          expect.objectContaining({ category: expect.objectContaining({ name: 'Moradia' }), monthlyLimit: 2000 }),
        ]),
      );
    });

    it('should return empty array when no budgets exist', async () => {
      (budgetService.list as jest.Mock).mockResolvedValue([]);

      await BudgetController.list(mockRequest, mockReply);

      expect(mockReply.send).toHaveBeenCalledWith([]);
    });
  });

  describe('upsert', () => {
    it('should send the budget when service returns a mapped budget', async () => {
      const budgetData = { categoryId: MOCK_CAT_ID, monthlyLimit: 2000 };
      const mockBudget = {
        id: MOCK_ID, categoryId: MOCK_CAT_ID, monthlyLimit: 2000,
        category: { id: MOCK_CAT_ID, name: 'Moradia' },
        userId: 'user-1', month: 5, year: 2026,
      };
      (budgetService.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(budgetService.upsert).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ categoryId: MOCK_CAT_ID, monthlyLimit: 2000 }),
      );
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ categoryId: MOCK_CAT_ID, monthlyLimit: 2000 }),
      );
    });

    it('returns 402 when service returns limitReached', async () => {
      mockRequest.body = { categoryId: MOCK_CAT_ID, monthlyLimit: 500 };
      (budgetService.upsert as jest.Mock).mockResolvedValue({
        limitReached: true,
        current: 3,
        limit: 3,
        featureKey: 'budgets_active',
      });

      await BudgetController.upsert(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(402);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({
          featureKey: 'budgets_active',
          limit: 3,
          current: 3,
          message: expect.stringContaining('3'),
          upgradeHint: expect.any(String),
        }),
      );
    });

    it('allows creation when service returns a budget (below limit)', async () => {
      mockRequest.body = { categoryId: MOCK_CAT_ID, monthlyLimit: 500 };
      const mockBudget = {
        id: MOCK_ID, categoryId: MOCK_CAT_ID, monthlyLimit: 500,
        category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' },
        userId: 'user-1', month: 5, year: 2026,
      };
      (budgetService.upsert as jest.Mock).mockResolvedValue(mockBudget);

      await BudgetController.upsert(mockRequest, mockReply);

      expect(mockReply.status).not.toHaveBeenCalledWith(402);
      expect(mockReply.send).toHaveBeenCalledWith(expect.objectContaining({ categoryId: MOCK_CAT_ID }));
    });

    it('should upsert with optional month and year', async () => {
      const budgetData = { categoryId: MOCK_CAT_ID, monthlyLimit: 500, month: 5, year: 2026 };
      const mockBudget = {
        id: MOCK_ID, ...budgetData, userId: 'user-1',
        category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' },
      };
      (budgetService.upsert as jest.Mock).mockResolvedValue(mockBudget);
      mockRequest.body = budgetData;

      await BudgetController.upsert(mockRequest, mockReply);

      expect(budgetService.upsert).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({ categoryId: MOCK_CAT_ID, month: 5, year: 2026 }),
      );
    });
  });

  describe('delete', () => {
    it('should return 204 when service returns { ok: true }', async () => {
      (budgetService.delete as jest.Mock).mockResolvedValue({ ok: true });
      mockRequest.params = { id: MOCK_ID };

      await BudgetController.delete(mockRequest, mockReply);

      expect(budgetService.delete).toHaveBeenCalledWith('user-1', MOCK_ID);
      expect(mockReply.status).toHaveBeenCalledWith(204);
      expect(mockReply.send).toHaveBeenCalledWith();
    });

    it('should return 404 when service returns { notFound: true }', async () => {
      (budgetService.delete as jest.Mock).mockResolvedValue({ notFound: true });
      mockRequest.params = { id: MOCK_ID };

      await BudgetController.delete(mockRequest, mockReply);

      expect(mockReply.status).toHaveBeenCalledWith(404);
      expect(mockReply.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.any(String) }),
      );
    });
  });
});
