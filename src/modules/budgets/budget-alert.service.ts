import { prisma } from '../../lib/prisma';
import { getInternalUserById } from '../../lib/auth-service.client';
import { notificationServiceClient } from '../../lib/notification-service.client';

type ExpenseInput = {
  categoryId: string | null | undefined;
  billingDate: Date;
  amount: number;
  type: string;
};

function monthYearFromDate(date: Date): { month: number; year: number } {
  return { month: date.getUTCMonth() + 1, year: date.getUTCFullYear() };
}

function monthRange(year: number, month: number): { startDate: Date; endDate: Date } {
  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { startDate, endDate };
}

export class BudgetAlertService {
  async checkCreate(userId: string, input: ExpenseInput): Promise<void> {
    if (input.type !== 'expense' || !input.categoryId) return;

    const { month, year } = monthYearFromDate(input.billingDate);
    const budget = await this.getBudget(userId, input.categoryId, month, year);
    if (!budget) return;

    const { startDate, endDate } = monthRange(year, month);
    const spentBefore = await this.sumExpenses(userId, input.categoryId, startDate, endDate);
    const spentAfter = spentBefore + input.amount;

    await this.notifyIfJustExceeded(userId, budget, month, year, spentBefore, spentAfter);
  }

  async checkUpdate(
    userId: string,
    input: ExpenseInput,
    excludeTransactionId: string,
  ): Promise<void> {
    if (input.type !== 'expense' || !input.categoryId) return;

    const { month, year } = monthYearFromDate(input.billingDate);
    const budget = await this.getBudget(userId, input.categoryId, month, year);
    if (!budget) return;

    const { startDate, endDate } = monthRange(year, month);
    const spentExcludingSelf = await this.sumExpenses(userId, input.categoryId, startDate, endDate, excludeTransactionId);
    const spentAfter = spentExcludingSelf + input.amount;

    await this.notifyIfJustExceeded(userId, budget, month, year, spentExcludingSelf, spentAfter);
  }

  async checkBulk(userId: string, rows: ExpenseInput[]): Promise<void> {
    const groups = new Map<string, { categoryId: string; month: number; year: number; total: number }>();

    for (const row of rows) {
      if (row.type !== 'expense' || !row.categoryId) continue;

      const { month, year } = monthYearFromDate(row.billingDate);
      const key = `${row.categoryId}|${year}-${month}`;
      const group = groups.get(key);

      if (group) {
        group.total += row.amount;
      } else {
        groups.set(key, { categoryId: row.categoryId, month, year, total: row.amount });
      }
    }

    for (const group of groups.values()) {
      const budget = await this.getBudget(userId, group.categoryId, group.month, group.year);
      if (!budget) continue;

      const { startDate, endDate } = monthRange(group.year, group.month);
      const spentBefore = await this.sumExpenses(userId, group.categoryId, startDate, endDate);
      const spentAfter = spentBefore + group.total;

      await this.notifyIfJustExceeded(userId, budget, group.month, group.year, spentBefore, spentAfter);
    }
  }

  private async getBudget(userId: string, categoryId: string, month: number, year: number) {
    return prisma.budget.findUnique({
      where: { userId_categoryId_month_year: { userId, categoryId, month, year } },
      include: { category: { select: { id: true, name: true } } },
    });
  }

  private async sumExpenses(
    userId: string,
    categoryId: string,
    startDate: Date,
    endDate: Date,
    excludeTransactionId?: string,
  ): Promise<number> {
    const rows = await prisma.transaction.findMany({
      where: {
        userId,
        categoryId,
        type: 'expense',
        billingDate: { gte: startDate, lte: endDate },
        ...(excludeTransactionId ? { id: { not: excludeTransactionId } } : {}),
      },
      select: { amount: true },
    });

    return rows.reduce((sum, row) => sum + Number(row.amount), 0);
  }

  private async notifyIfJustExceeded(
    userId: string,
    budget: { monthlyLimit: unknown; category: { id: string; name: string } | null },
    month: number,
    year: number,
    spentBefore: number,
    spentAfter: number,
  ): Promise<void> {
    const limit = Number(budget.monthlyLimit);
    const wasWithinBudget = spentBefore <= limit;
    const isNowOverBudget = spentAfter > limit;

    if (!wasWithinBudget || !isNowOverBudget) return;

    const user = await getInternalUserById(userId);
    if (!user?.email) return;

    const categoryName = budget.category?.name ?? 'Outros';
    const actualSpent = Math.round(spentAfter * 100) / 100;

    await notificationServiceClient.sendTransactionalEmail({
      recipient: user.email,
      templateKey: 'budget-exceeded',
      templateData: { categoryName, monthlyLimit: limit, actualSpent, month, year },
      subject: `Orçamento de ${categoryName} estourado`,
      fallbackBody: `Voce ultrapassou o limite de R$ ${limit} em ${categoryName}.`,
      idempotencyKey: `budget-exceeded:${userId}:${budget.category?.id ?? categoryName}:${year}-${String(month).padStart(2, '0')}`,
    });
  }
}

export const budgetAlertService = new BudgetAlertService();
