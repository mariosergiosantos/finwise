import { differenceInDays } from 'date-fns';
import { Logged } from '../../lib/logger.decorator';
import type { ContextualLogger } from '../../lib/logger';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { asScope, transactionScopeWhere, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { incomePlanService } from '../income-plan/income-plan.service';
import { findFutureContributions } from './future-contributions';
import { bucketOf, buildIncomeBuckets, percentOf, type BucketKey } from './income-buckets';

const SAAS_HUNTER_TRANSACTION_LIMIT = 1000;
/** Meses anteriores usados como base no bloco "O que mudou" da tela de Analise. */
const COMPARISON_MONTHS = 3;
const TOP_CATEGORY_CHANGES = 6;

const round2 = (value: number) => Math.round(value * 100) / 100;
const round1 = (value: number) => Math.round(value * 10) / 10;

@Logged('Analytics')
export class AnalyticsService {
  private logger!: ContextualLogger;

  private sanitizePromptText(text: string): string {
    return text
      .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF]')
      .replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, '[CNPJ]')
      .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL]')
      .replace(/\b\d{10,}\b/g, '[NUM_CONTA]')
      .trim();
  }

  /**
   * Na visao familiar varios membros podem orcar a mesma categoria: soma os limites.
   * Agrupa pelo NOME, o mesmo criterio do gasto realizado — categorias personalizadas sao
   * por usuario, entao dois membros com "Mercado" tem ids diferentes mas o gasto e um so.
   */
  private mergeBudgetsByCategory<T extends { monthlyLimit: unknown; category: { id: string; name: string } | null }>(budgets: T[]) {
    const merged = new Map<string, { monthlyLimit: number; category: { id: string; name: string } | null }>();

    for (const budget of budgets ?? []) {
      const key = budget.category?.name ?? 'Outros';
      const current = merged.get(key);
      merged.set(key, {
        monthlyLimit: (current?.monthlyLimit ?? 0) + Number(budget.monthlyLimit),
        category: budget.category,
      });
    }

    return [...merged.values()];
  }

  private monthRange(year: number, month: number) {
    const startDate = new Date(Date.UTC(year, month - 1, 1));
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
    return { startDate, endDate };
  }

  /**
   * Divisao da renda do mes nas tres fatias do plano do usuario (padrao 50-30-20). Futuro soma as
   * despesas em categorias FINANCIAL_GOALS, os aportes em metas e as transferencias para contas de
   * investimento. Despesa em categoria sem tipo fica em `unclassifiedPercent`, fora das fatias.
   */
  async getRule503020(userIdOrScope: string | DataScope, month: number, year: number) {
    const scope = asScope(userIdOrScope);
    const { startDate, endDate } = this.monthRange(year, month);

    this.logger?.debug({ userId: scope.requesterId, scopeMode: scope.mode, startDate, endDate }, 'Querying income plan rule data');

    const [transactions, plan, contributions] = await Promise.all([
      prisma.transaction.findMany({
        where: {
          ...transactionScopeWhere(scope),
          ...COUNTED_IN_TOTALS,
          transactionDate: { gte: startDate, lte: endDate },
        },
        select: {
          id: true,
          amount: true,
          type: true,
          transactionDate: true,
          category: { select: { ruleType: true } },
          subCategory: { select: { ruleType: true } },
        },
      }),
      incomePlanService.get(scope.requesterId),
      findFutureContributions(scope, startDate, endDate),
    ]);

    let totalIncome = 0;
    let unclassified = 0;
    const expenseByBucket: Record<BucketKey, number> = { essential: 0, lifestyle: 0, future: 0 };

    for (const transaction of transactions ?? []) {
      const amount = Number(transaction.amount);
      if (transaction.type === 'income') {
        totalIncome += amount;
        continue;
      }
      const bucket = bucketOf(transaction);
      if (bucket) expenseByBucket[bucket] += amount;
      else unclassified += amount;
    }

    const [essential, lifestyle, future] = buildIncomeBuckets(totalIncome, expenseByBucket, contributions, plan);

    return {
      totalIncome: round2(totalIncome),
      essentialPercent: Math.round(essential.percent),
      lifestylePercent: Math.round(lifestyle.percent),
      savingsPercent: Math.round(future.percent),
      unclassifiedPercent: Math.round(percentOf(unclassified, totalIncome)),
      targets: { essential: plan.essentialPct, lifestyle: plan.lifestylePct, future: plan.futurePct },
    };
  }

  async getSaaSHunter(userIdOrScope: string | DataScope) {
    const ninetyDaysAgo = new Date();
    ninetyDaysAgo.setDate(ninetyDaysAgo.getDate() - 90);

    const transactions = await prisma.transaction.findMany({
      where: {
        ...transactionScopeWhere(asScope(userIdOrScope)),
        ...COUNTED_IN_TOTALS,
        type: 'expense',
        transactionDate: {
          gte: ninetyDaysAgo,
        },
      },
      select: { id: true, description: true, amount: true, transactionDate: true },
      orderBy: { transactionDate: 'desc' },
      take: SAAS_HUNTER_TRANSACTION_LIMIT,
    });

    const subscriptions: Record<string, any[]> = {};

    for (const transaction of transactions ?? []) {
      const rawDescription = transaction.description || '';
      const normalizedDescription = rawDescription.replace(/[^a-zA-Z\s]/g, '').trim().toUpperCase();
      if (!normalizedDescription) continue;

      if (!subscriptions[normalizedDescription]) subscriptions[normalizedDescription] = [];
      subscriptions[normalizedDescription].push({
        ...transaction,
        date: transaction.transactionDate,
        amount: Number(transaction.amount),
      });
    }

    const result = [];

    for (const [name, items] of Object.entries(subscriptions)) {
      if (items.length < 2) continue;

      const sorted = [...items].sort((a, b) => a.date.getTime() - b.date.getTime());
      let recurringCount = 0;
      let hasIncreased = false;
      let hasDuplicate = false;

      for (let index = 1; index < sorted.length; index++) {
        const previous = sorted[index - 1];
        const current = sorted[index];

        const days = differenceInDays(current.date, previous.date);
        const amountDiff = Math.abs(current.amount - previous.amount) / previous.amount;

        if (days >= 25 && days <= 35) {
          if (amountDiff < 0.05) {
            recurringCount++;
          }
          if (current.amount > previous.amount * 1.05) {
            hasIncreased = true;
          }
        }

        if (days < 20) {
          hasDuplicate = true;
        }
      }

      if (recurringCount >= 1) {
        const last = sorted[sorted.length - 1];
        const nextExpectedDate = new Date(last.date);
        nextExpectedDate.setDate(nextExpectedDate.getDate() + 30);

        result.push({
          name,
          lastAmount: last.amount,
          previousAmount: sorted[sorted.length - 2].amount,
          nextExpectedDate: nextExpectedDate.toISOString().split('T')[0],
          status: hasIncreased ? 'increased' : hasDuplicate ? 'duplicate' : 'active',
        });
      }
    }

    return result;
  }

  async getBudgetVariance(userIdOrScope: string | DataScope, month: number, year: number) {
    const scope = asScope(userIdOrScope);
    const { startDate, endDate } = this.monthRange(year, month);

    const budgets = this.mergeBudgetsByCategory(await findEffectiveBudgets(scope, month, year));

    const expenses = await prisma.transaction.findMany({
      where: {
        ...transactionScopeWhere(scope),
        ...COUNTED_IN_TOTALS,
        type: 'expense',
        transactionDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } },
    });

    const actualSpent: Record<string, number> = {};
    for (const expense of expenses ?? []) {
      const categoryName = expense.category?.name ?? 'Outros';
      actualSpent[categoryName] = (actualSpent[categoryName] || 0) + Number(expense.amount);
    }

    return (budgets ?? []).map((budget) => {
      const categoryName = budget.category?.name ?? 'Outros';
      const spent = actualSpent[categoryName] || 0;
      const remaining = Number(budget.monthlyLimit) - spent;
      return {
        category: categoryName,
        categoryId: budget.category?.id,
        budgetLimit: Number(budget.monthlyLimit),
        actualSpent: Math.round(spent * 100) / 100,
        remaining: Math.round(remaining * 100) / 100,
        varianceAmount: Math.round(Math.abs(remaining) * 100) / 100,
        variancePercentage: Number(budget.monthlyLimit) > 0 ? (spent / Number(budget.monthlyLimit)) * 100 : 0,
        isOverBudget: spent > Number(budget.monthlyLimit),
      };
    });
  }

  async getBudgetSpending(userIdOrScope: string | DataScope, month: number, year: number) {
    const { startDate, endDate } = this.monthRange(year, month);

    const expenses = await prisma.transaction.findMany({
      where: {
        ...transactionScopeWhere(asScope(userIdOrScope)),
        ...COUNTED_IN_TOTALS,
        type: 'expense',
        transactionDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, category: { select: { name: true } } },
    });

    const spending: Record<string, number> = {};
    for (const expense of expenses ?? []) {
      const categoryName = expense.category?.name ?? 'Outros';
      spending[categoryName] = (spending[categoryName] || 0) + Number(expense.amount);
    }
    return spending;
  }

  /** Receitas e despesas dos 6 meses que terminam em (month, year); padrao: o mes atual. */
  async getSummary(userIdOrScope: string | DataScope, month?: number, year?: number) {
    const scopeWhere = transactionScopeWhere(asScope(userIdOrScope));
    const results = [];
    const now = new Date();
    const lastMonthIndex = (month ?? now.getMonth() + 1) - 1;
    const lastYear = year ?? now.getFullYear();

    for (let index = 5; index >= 0; index--) {
      const date = new Date(lastYear, lastMonthIndex - index, 1);
      const month = date.getMonth() + 1;
      const year = date.getFullYear();
      const monthName = date.toLocaleString('pt-BR', { month: 'short' });

      const { startDate, endDate } = this.monthRange(year, month);

      const transactions = await prisma.transaction.findMany({
        where: {
          ...scopeWhere,
          ...COUNTED_IN_TOTALS,
          transactionDate: { gte: startDate, lte: endDate },
        },
        select: { amount: true, type: true },
      });

      let income = 0;
      let expenses = 0;

      for (const transaction of transactions ?? []) {
        if (transaction.type === 'income') income += Number(transaction.amount);
        else expenses += Number(transaction.amount);
      }

      results.push({
        month: monthName.charAt(0).toUpperCase() + monthName.slice(1).replace('.', ''),
        income: Math.round(income),
        expenses: Math.round(expenses),
      });
    }

    return results;
  }

  async buildInsightsContext(userId: string) {
    const month = new Date().getMonth() + 1;
    const year = new Date().getFullYear();

    const [rule503020, saas, variance, rawTransactions] = await Promise.all([
      this.getRule503020(userId, month, year),
      this.getSaaSHunter(userId),
      this.getBudgetVariance(userId, month, year),
      prisma.transaction.findMany({
        where: { userId, ...COUNTED_IN_TOTALS },
        select: {
          description: true,
          amount: true,
          type: true,
          transactionDate: true,
          category: { select: { name: true } },
        },
        orderBy: { transactionDate: 'desc' },
        take: 70,
      }),
    ]);

    const transactions = rawTransactions.map((transaction) => ({
      description: this.sanitizePromptText(transaction.description),
      amount: Number(transaction.amount),
      type: transaction.type,
      category: transaction.category?.name ?? 'Outros',
      transactionDate: transaction.transactionDate,
    }));

    return {
      summary: rule503020,
      subscriptions: saas,
      budgets_variance: variance,
      recent_transactions: transactions,
    };
  }

  /**
   * Tudo da tela de Analise em uma chamada, nos tres blocos dela:
   * - "Estou no plano?": `plan`, `buckets` (fatias contra o plano) e `unclassified` (sem tipo);
   * - "O que mudou": `changes` (mes contra a media dos meses anteriores), `spendingByCategory`
   *   e `topSubcategories`;
   * - "Onde economizar": `savingsOpportunities` (assinaturas que subiram ou duplicaram e
   *   orcamentos estourados).
   * `financialRule`, `saasAnalysis` e `budgetAccuracy` seguem no retorno por compatibilidade.
   */
  async getOverview(userIdOrScope: string | DataScope, month: number, year: number) {
    const scope = asScope(userIdOrScope);
    const { startDate, endDate } = this.monthRange(year, month);
    const comparisonStart = new Date(Date.UTC(year, month - 1 - COMPARISON_MONTHS, 1));
    const scopeWhere = transactionScopeWhere(scope);

    const [periodTransactions, previousExpenses, rawBudgets, saasAnalysis, plan, contributions] = await Promise.all([
      prisma.transaction.findMany({
        where: { ...scopeWhere, ...COUNTED_IN_TOTALS, transactionDate: { gte: startDate, lte: endDate } },
        select: {
          amount: true,
          type: true,
          category: { select: { id: true, name: true, ruleType: true, isSystem: true } },
          subCategory: { select: { id: true, name: true, ruleType: true } },
        },
      }),
      prisma.transaction.findMany({
        where: { ...scopeWhere, ...COUNTED_IN_TOTALS, type: 'expense', transactionDate: { gte: comparisonStart, lt: startDate } },
        select: { amount: true, transactionDate: true, category: { select: { name: true } } },
      }),
      findEffectiveBudgets(scope, month, year),
      this.getSaaSHunter(scope),
      incomePlanService.get(scope.requesterId),
      findFutureContributions(scope, startDate, endDate),
    ]);
    const budgets = this.mergeBudgetsByCategory(rawBudgets);

    let totalSpent = 0;
    let totalIncome = 0;
    const expenseByBucket: Record<BucketKey, number> = { essential: 0, lifestyle: 0, future: 0 };
    // `isSystem`: categoria padrao, que o usuario nao edita; a saida e escolher a subcategoria.
    const unclassifiedMap = new Map<string, { id: string | null; name: string; isSystem: boolean; amount: number }>();

    const categoryMap: Record<string, number> = {};
    const subcategoryMap: Record<string, { amount: number; category: string }> = {};

    for (const transaction of periodTransactions) {
      const amount = Number(transaction.amount);

      if (transaction.type === 'income') {
        totalIncome += amount;
        continue;
      }

      totalSpent += amount;

      const bucket = bucketOf(transaction);
      if (bucket) {
        expenseByBucket[bucket] += amount;
      } else {
        const key = transaction.category?.id ?? 'none';
        const current = unclassifiedMap.get(key) ?? {
          id: transaction.category?.id ?? null,
          name: transaction.category?.name ?? 'Sem categoria',
          isSystem: transaction.category?.isSystem ?? false,
          amount: 0,
        };
        current.amount += amount;
        unclassifiedMap.set(key, current);
      }

      const category = transaction.category?.name ?? 'Outros';
      categoryMap[category] = (categoryMap[category] || 0) + amount;

      const subcategory = transaction.subCategory?.name;
      if (subcategory) {
        if (!subcategoryMap[subcategory]) subcategoryMap[subcategory] = { amount: 0, category };
        subcategoryMap[subcategory].amount += amount;
      }
    }

    const buckets = buildIncomeBuckets(totalIncome, expenseByBucket, contributions, plan);
    const [essentialBucket, lifestyleBucket, futureBucket] = buckets;

    const unclassifiedCategories = [...unclassifiedMap.values()]
      .map((entry) => ({ ...entry, amount: round2(entry.amount) }))
      .sort((a, b) => b.amount - a.amount);
    const unclassifiedAmount = round2(unclassifiedCategories.reduce((sum, entry) => sum + entry.amount, 0));

    const financialRule = {
      totalIncome: round2(totalIncome),
      essential: essentialBucket.amount,
      lifestyle: lifestyleBucket.amount,
      savings: futureBucket.amount,
      essentialPercent: essentialBucket.percent,
      lifestylePercent: lifestyleBucket.percent,
      savingsPercent: futureBucket.percent,
    };

    const budgetAccuracy = budgets.map((budget) => {
      const categoryName = budget.category?.name ?? 'Outros';
      const spent = categoryMap[categoryName] || 0;
      const limit = Number(budget.monthlyLimit);
      const remaining = limit - spent;
      return {
        category: categoryName,
        categoryId: budget.category?.id,
        budgetLimit: limit,
        actualSpent: round2(spent),
        remaining: round2(remaining),
        varianceAmount: round2(Math.abs(remaining)),
        variancePercentage: limit > 0 ? Math.round((spent / limit) * 1000) / 10 : 0,
        isOverBudget: spent > limit,
      };
    });

    const spendingByCategory = Object.entries(categoryMap)
      .map(([category, amount]) => ({
        category,
        amount: round2(amount),
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount);

    const topSubcategories = Object.entries(subcategoryMap)
      .map(([subcategory, { amount, category }]) => ({
        subcategory,
        category,
        amount: round2(amount),
        percentage: totalSpent > 0 ? Math.round((amount / totalSpent) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 10);

    const savingsOpportunities = [
      ...saasAnalysis
        .filter((subscription) => subscription.status !== 'active')
        .map((subscription) => ({
          kind: subscription.status === 'increased' ? 'subscription_increased' as const : 'subscription_duplicate' as const,
          name: subscription.name,
          amount: subscription.lastAmount,
          previousAmount: subscription.previousAmount,
        })),
      ...budgetAccuracy
        .filter((budget) => budget.isOverBudget)
        .map((budget) => ({
          kind: 'budget_over' as const,
          name: budget.category,
          amount: budget.actualSpent,
          budgetLimit: budget.budgetLimit,
          excess: budget.varianceAmount,
        })),
    ];

    return {
      period: { month, year },
      totalSpent: round2(totalSpent),
      totalIncome: round2(totalIncome),
      plan,
      buckets,
      unclassified: {
        amount: unclassifiedAmount,
        percent: percentOf(unclassifiedAmount, totalIncome),
        categories: unclassifiedCategories,
      },
      changes: this.compareWithPreviousMonths(totalSpent, categoryMap, previousExpenses),
      savingsOpportunities,
      financialRule,
      saasAnalysis,
      budgetAccuracy,
      spendingByCategory,
      topSubcategories,
    };
  }

  /**
   * Gasto do mes contra a media dos meses anteriores. A media divide so pelos meses que tiveram
   * gasto: quem comecou a usar o app ha um mes nao ve uma "queda" falsa por meses vazios.
   */
  private compareWithPreviousMonths(
    totalSpent: number,
    currentByCategory: Record<string, number>,
    previousExpenses: Array<{ amount: unknown; transactionDate: Date; category: { name: string } | null }>,
  ) {
    const months = new Set<string>();
    const previousByCategory: Record<string, number> = {};
    let previousTotal = 0;

    for (const expense of previousExpenses) {
      const amount = Number(expense.amount);
      const date = new Date(expense.transactionDate);
      months.add(`${date.getUTCFullYear()}-${date.getUTCMonth()}`);
      previousTotal += amount;
      const category = expense.category?.name ?? 'Outros';
      previousByCategory[category] = (previousByCategory[category] || 0) + amount;
    }

    const monthsCompared = months.size;
    if (monthsCompared === 0) {
      return { monthsCompared: 0, previousAverage: null, deltaPercent: null, categories: [] };
    }

    const previousAverage = previousTotal / monthsCompared;
    const names = new Set([...Object.keys(currentByCategory), ...Object.keys(previousByCategory)]);
    const categories = [...names]
      .map((category) => {
        const current = currentByCategory[category] || 0;
        const average = (previousByCategory[category] || 0) / monthsCompared;
        return { category, current: round2(current), average: round2(average), delta: round2(current - average) };
      })
      .filter((entry) => entry.delta !== 0)
      .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
      .slice(0, TOP_CATEGORY_CHANGES);

    return {
      monthsCompared,
      previousAverage: round2(previousAverage),
      deltaPercent: previousAverage > 0 ? round1(((totalSpent - previousAverage) / previousAverage) * 100) : null,
      categories,
    };
  }
}
