import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { coreFinanceServiceSyncClient } from '../../lib/core-finance-service-sync.client';
import { subscriptionService } from '../billing/billing.service';
import { FEATURE_KEYS } from '../../lib/feature-keys';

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
  category: { id: string; name: string } | null;
}

export interface LimitReachedResult {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
}

function mapBudget(b: BudgetWithCategory): MappedBudget {
  return { ...b, monthlyLimit: Number(b.monthlyLimit) };
}

export class BudgetService {
  async list(userId: string): Promise<MappedBudget[]> {
    const budgets = await prisma.budget.findMany({
      where: { userId },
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
    },
  ): Promise<MappedBudget | LimitReachedResult> {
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
      const budgetLimit = await subscriptionService.getFeatureLimit(userId, FEATURE_KEYS.BUDGETS_ACTIVE);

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
      update: { monthlyLimit: data.monthlyLimit },
      create: {
        userId,
        categoryId: data.categoryId,
        monthlyLimit: data.monthlyLimit,
        month: budgetMonth,
        year: budgetYear,
      },
      include: { category: true },
    });

    await coreFinanceServiceSyncClient.syncBudget({
      id: budget.id,
      userId: budget.userId,
      categoryId: budget.categoryId,
      monthlyLimit: Number(budget.monthlyLimit),
      month: budget.month,
      year: budget.year,
    });

    return mapBudget(budget);
  }

  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    try {
      await prisma.budget.delete({ where: { id, userId } });
      await coreFinanceServiceSyncClient.deleteBudget(id);
      return { ok: true };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2025') {
        return { notFound: true };
      }
      throw e;
    }
  }
}

export const budgetService = new BudgetService();
