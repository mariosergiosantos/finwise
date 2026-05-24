import { BudgetService } from './budget.service';
import { prisma } from '../../lib/prisma';
import { subscriptionService } from '../subscriptions/subscription.service';
import { Prisma } from '@prisma/client';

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

const MOCK_USER_ID = 'user-1';
const MOCK_ID = '550e8400-e29b-41d4-a716-446655440000';
const MOCK_CAT_ID = 'a1000000-0000-4000-8000-000000000003';

function makeBudget(overrides: Record<string, unknown> = {}) {
  return {
    id: MOCK_ID,
    userId: MOCK_USER_ID,
    categoryId: MOCK_CAT_ID,
    monthlyLimit: 2000,
    month: 5,
    year: 2026,
    category: { id: MOCK_CAT_ID, name: 'Moradia' },
    ...overrides,
  };
}

describe('BudgetService', () => {
  let service: BudgetService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BudgetService();
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
    (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
  });

  // ── list ──────────────────────────────────────────────────────────────────

  describe('list', () => {
    it('returns budgets with monthlyLimit converted to number', async () => {
      const rawBudgets = [
        makeBudget({ monthlyLimit: 2000 }),
        makeBudget({ monthlyLimit: 500, category: { id: MOCK_CAT_ID, name: 'Lazer/Entretenimento' } }),
      ];
      (prisma.budget.findMany as jest.Mock).mockResolvedValue(rawBudgets);

      const result = await service.list(MOCK_USER_ID);

      expect(prisma.budget.findMany).toHaveBeenCalledWith({
        where: { userId: MOCK_USER_ID },
        orderBy: { category: { name: 'asc' } },
        include: { category: true },
      });
      expect(result).toHaveLength(2);
      expect(typeof result[0].monthlyLimit).toBe('number');
      expect(result[0].monthlyLimit).toBe(2000);
    });

    it('returns empty array when no budgets exist', async () => {
      (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.list(MOCK_USER_ID);

      expect(result).toEqual([]);
    });
  });

  // ── upsert ────────────────────────────────────────────────────────────────

  describe('upsert', () => {
    it('creates a budget when below plan limit', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      (prisma.budget.count as jest.Mock).mockResolvedValue(2);
      const mockBudget = makeBudget();
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 2000,
      });

      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).not.toHaveProperty('limitReached');
      expect((result as { monthlyLimit: number }).monthlyLimit).toBe(2000);
    });

    it('returns limitReached when at or above plan limit', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      (prisma.budget.count as jest.Mock).mockResolvedValue(3);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 500,
      });

      expect(result).toEqual({
        limitReached: true,
        current: 3,
        limit: 3,
        featureKey: 'budgets_active',
      });
      expect(prisma.budget.upsert).not.toHaveBeenCalled();
    });

    it('skips limit check when updating an existing budget', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue({ id: MOCK_ID });
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(3);
      const mockBudget = makeBudget({ monthlyLimit: 1500 });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 1500,
      });

      expect(subscriptionService.getFeatureLimit).not.toHaveBeenCalled();
      expect(prisma.budget.count).not.toHaveBeenCalled();
      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).not.toHaveProperty('limitReached');
    });

    it('allows creation when limit is undefined (unlimited plan)', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(undefined);
      const mockBudget = makeBudget();
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 2000,
      });

      expect(prisma.budget.count).not.toHaveBeenCalled();
      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).not.toHaveProperty('limitReached');
    });

    it('allows creation when limit is null (unlimited plan)', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      (subscriptionService.getFeatureLimit as jest.Mock).mockResolvedValue(null);
      const mockBudget = makeBudget();
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 2000,
      });

      expect(prisma.budget.count).not.toHaveBeenCalled();
      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).not.toHaveProperty('limitReached');
    });

    it('defaults month and year to current date when not provided', async () => {
      const now = new Date();
      const mockBudget = makeBudget({ month: now.getMonth() + 1, year: now.getFullYear() });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 2000,
      });

      expect(prisma.budget.findUnique).toHaveBeenCalledWith({
        where: {
          userId_categoryId_month_year: {
            userId: MOCK_USER_ID,
            categoryId: MOCK_CAT_ID,
            month: now.getMonth() + 1,
            year: now.getFullYear(),
          },
        },
      });
    });

    it('uses provided month and year when given', async () => {
      const mockBudget = makeBudget({ month: 3, year: 2025 });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 500,
        month: 3,
        year: 2025,
      });

      expect(prisma.budget.findUnique).toHaveBeenCalledWith({
        where: {
          userId_categoryId_month_year: expect.objectContaining({ month: 3, year: 2025 }),
        },
      });
      expect(prisma.budget.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ month: 3, year: 2025 }),
        }),
      );
    });

    it('converts monthlyLimit to number in the returned budget', async () => {
      const mockBudget = makeBudget({ monthlyLimit: '1234.56' as unknown as number });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue(mockBudget);

      const result = await service.upsert(MOCK_USER_ID, {
        categoryId: MOCK_CAT_ID,
        monthlyLimit: 1234.56,
      });

      expect(typeof (result as { monthlyLimit: number }).monthlyLimit).toBe('number');
      expect((result as { monthlyLimit: number }).monthlyLimit).toBe(1234.56);
    });
  });

  // ── delete ────────────────────────────────────────────────────────────────

  describe('delete', () => {
    it('returns { ok: true } when budget is found and deleted', async () => {
      (prisma.budget.delete as jest.Mock).mockResolvedValue({ id: MOCK_ID });

      const result = await service.delete(MOCK_USER_ID, MOCK_ID);

      expect(prisma.budget.delete).toHaveBeenCalledWith({
        where: { id: MOCK_ID, userId: MOCK_USER_ID },
      });
      expect(result).toEqual({ ok: true });
    });

    it('returns { notFound: true } when Prisma throws P2025', async () => {
      const p2025Error = new Prisma.PrismaClientKnownRequestError('Record not found', {
        code: 'P2025',
        clientVersion: '5.0.0',
      });
      (prisma.budget.delete as jest.Mock).mockRejectedValue(p2025Error);

      const result = await service.delete(MOCK_USER_ID, MOCK_ID);

      expect(result).toEqual({ notFound: true });
    });

    it('rethrows errors that are not P2025', async () => {
      const unexpectedError = new Error('Database connection lost');
      (prisma.budget.delete as jest.Mock).mockRejectedValue(unexpectedError);

      await expect(service.delete(MOCK_USER_ID, MOCK_ID)).rejects.toThrow('Database connection lost');
    });

    it('rethrows Prisma errors with codes other than P2025', async () => {
      const otherPrismaError = new Prisma.PrismaClientKnownRequestError('Constraint failed', {
        code: 'P2002',
        clientVersion: '5.0.0',
      });
      (prisma.budget.delete as jest.Mock).mockRejectedValue(otherPrismaError);

      await expect(service.delete(MOCK_USER_ID, MOCK_ID)).rejects.toThrow();
    });
  });
});
