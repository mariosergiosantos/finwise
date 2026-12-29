import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { andCompetence, competenceMonthOf } from '../../lib/competence-month';
import { prisma } from '../../lib/prisma';
import { notifyUser } from '../../lib/notify-user';
import { findEffectiveBudget } from './effective-budgets';

type ExpenseInput = {
  categoryId: string | null | undefined;
  transactionDate: Date;
  /** Mês da fatura do cartão; null = o orçamento consumido é o do mês da compra. */
  billingMonth: Date | null;
  amount: number;
  type: string;
};

/** Mês do orçamento que a despesa consome: o de competência. */
function budgetMonth(row: ExpenseInput): { month: number; year: number } {
  const [year, month] = competenceMonthOf(row).split('-').map(Number);
  return { month, year };
}

function monthRange(year: number, month: number): { startDate: Date; endDate: Date } {
  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  return { startDate, endDate };
}

export class BudgetAlertService {
  async checkCreate(userId: string, input: ExpenseInput): Promise<void> {
    if (input.type !== 'expense' || !input.categoryId) return;

    const { month, year } = budgetMonth(input);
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

    const { month, year } = budgetMonth(input);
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

      const { month, year } = budgetMonth(row);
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

  /** O limite que vale no mes da despesa, mesmo que tenha sido definido em um mes anterior. */
  private async getBudget(userId: string, categoryId: string, month: number, year: number) {
    return findEffectiveBudget(userId, categoryId, month, year);
  }

  private async sumExpenses(
    userId: string,
    categoryId: string,
    startDate: Date,
    endDate: Date,
    excludeTransactionId?: string,
  ): Promise<number> {
    const rows = await prisma.transaction.findMany({
      where: andCompetence(
        {
          userId,
          categoryId,
          type: 'expense',
          ...COUNTED_IN_TOTALS,
          ...(excludeTransactionId ? { id: { not: excludeTransactionId } } : {}),
        },
        { gte: startDate, lte: endDate },
      ),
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

    const categoryName = budget.category?.name ?? 'Outros';
    const actualSpent = Math.round(spentAfter * 100) / 100;

    await notifyUser(userId, {
      templateKey: 'budget-exceeded',
      templateData: { categoryName, monthlyLimit: limit, actualSpent, month, year },
      subject: `Orçamento de ${categoryName} estourado`,
      fallbackBody: `Voce ultrapassou o limite de R$ ${limit} em ${categoryName}.`,
      idempotencyKey: `budget-exceeded:${userId}:${budget.category?.id ?? categoryName}:${year}-${String(month).padStart(2, '0')}`,
    });
  }
}

export const budgetAlertService = new BudgetAlertService();
