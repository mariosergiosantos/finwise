import { Prisma } from '@prisma/client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { asScope, ownedScopeWhere, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';

type BudgetWithCategory = Awaited<ReturnType<typeof prisma.budget.findMany>>[number] & {
  category: { id: string; name: string } | null;
};

export interface MappedBudget {
  id: string;
  userId: string;
  categoryId: string;
  monthlyLimit: number;
  month: number;
  year: number;
  sharedWithFamily: boolean;
  category: { id: string; name: string } | null;
}

export interface LimitReachedResult {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
}

function mapBudget(budget: BudgetWithCategory): MappedBudget {
  return { ...budget, monthlyLimit: Number(budget.monthlyLimit) };
}

export class BudgetService {
  async list(userIdOrScope: string | DataScope): Promise<MappedBudget[]> {
    const budgets = await prisma.budget.findMany({
      where: ownedScopeWhere(asScope(userIdOrScope)),
      orderBy: { category: { name: 'asc' } },
      include: { category: true },
    });

    return budgets.map(mapBudget);
  }

  async upsert(
    userId: string,
    data: {
      categoryId: string;
      monthlyLimit: number;
      month?: number | null;
      year?: number | null;
      sharedWithFamily?: boolean;
    },
  ): Promise<MappedBudget | LimitReachedResult> {
    await assertCategoryOwnedBy(userId, [data.categoryId]);

    const now = new Date();
    const budgetMonth = data.month ?? now.getMonth() + 1;
    const budgetYear = data.year ?? now.getFullYear();

    const existing = await prisma.budget.findUnique({
      where: {
        userId_categoryId_month_year: {
          userId,
          categoryId: data.categoryId,
          month: budgetMonth,
          year: budgetYear,
        },
      },
    });

    if (!existing) {
      const budgetLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.BUDGETS_ACTIVE);

      if (budgetLimit !== undefined && budgetLimit !== null) {
        const currentCount = await prisma.budget.count({ where: { userId } });

        if (currentCount >= budgetLimit) {
          return {
            limitReached: true,
            current: currentCount,
            limit: budgetLimit,
            featureKey: FEATURE_KEYS.BUDGETS_ACTIVE,
          };
        }
      }
    }

    const budget = await prisma.budget.upsert({
      where: {
        userId_categoryId_month_year: {
          userId,
          categoryId: data.categoryId,
          month: budgetMonth,
          year: budgetYear,
        },
      },
      update: {
        monthlyLimit: data.monthlyLimit,
        ...(data.sharedWithFamily !== undefined ? { sharedWithFamily: data.sharedWithFamily } : {}),
      },
      create: {
        userId,
        categoryId: data.categoryId,
        monthlyLimit: data.monthlyLimit,
        month: budgetMonth,
        year: budgetYear,
        sharedWithFamily: data.sharedWithFamily ?? false,
      },
      include: { category: true },
    });

    return mapBudget(budget);
  }

  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    try {
      await prisma.budget.delete({ where: { id, userId } });
      return { ok: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }
}

export const budgetService = new BudgetService();
