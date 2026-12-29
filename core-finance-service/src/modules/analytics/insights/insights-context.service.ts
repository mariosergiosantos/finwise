import { andCompetence, competenceMonthOf } from '../../../lib/competence-month';
import { COUNTED_IN_TOTALS } from '../../../lib/account-balance';
import { asScope, transactionScopeWhere, type DataScope } from '../../../lib/data-scope';
import type { ContextualLogger } from '../../../lib/logger';
import { createServiceLogger } from '../../../lib/logger-instance';
import { netAmount } from '../../../lib/net-amount';
import { prisma } from '../../../lib/prisma';
import { resolvePeriod, type ResolvedPeriod } from '../../ai-tools/ai-tools.period';
import { portfolioAiToolsService, type PortfolioAiToolsService } from '../../ai-tools/ai-tools.portfolio.service';
import { aiText, aiToolsService, type AiToolsService } from '../../ai-tools/ai-tools.service';
import { AnalyticsService } from '../analytics.service';
import {
  buildInsightSignals,
  fromCents,
  round1,
  PROJECTION_MIN_DAY,
  round2,
  toCents,
  type CardInput,
  type ExpenseInput,
  type GoalInput,
  type InsightFocus,
  type InsightsContext,
  type MerchantInput,
} from './insight-signals';

/**
 * Contexto dos insights de IA (`GET /internal/sync/analytics-context`, lido pelo ai-service).
 * Junta os numeros do mes analisado e os transforma em sinais deterministicos; nao leva
 * transacoes cruas. Contrato: docs/superpowers/plans/2026-11-18-insights-mais-valor.md.
 */

/**
 * Fuso do dia civil do usuario (hoje, dia do mes, foco). Os intervalos de mes seguem em UTC,
 * porque as datas das transacoes sao gravadas assim.
 */
export const INSIGHTS_TIME_ZONE = 'America/Sao_Paulo';
/** Ate este dia do mes o mes corrente ainda tem pouco dado: analisa o ultimo mes fechado. */
const CLOSED_MONTH_UNTIL_DAY = 7;
const HISTORY_MONTHS = 12;
const MERCHANTS_CONSIDERED = 8;
const LARGE_EXPENSES_CONSIDERED = 5;
const NAME_MAX = 40;

const MONTH_NAMES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const civilDateFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: INSIGHTS_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});

/** Dia civil em `INSIGHTS_TIME_ZONE`, devolvido como meio-dia UTC desse dia (seguro para os helpers em UTC). */
export function civilDay(instant: Date): Date {
  const parts = Object.fromEntries(civilDateFormat.formatToParts(instant).map((part) => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12));
}

export interface InsightsContextDeps {
  now: () => Date;
  analytics: Pick<AnalyticsService, 'getOverview'>;
  aiTools: Pick<AiToolsService, 'aggregateTransactions' | 'searchTransactions' | 'goals' | 'creditCards' | 'recurring' | 'accounts'>;
  portfolio: Pick<PortfolioAiToolsService, 'investments' | 'financings'>;
  logger: Pick<ContextualLogger, 'warn'>;
}

export class InsightsContextService {
  private readonly deps: InsightsContextDeps;

  constructor(deps?: Partial<InsightsContextDeps>) {
    this.deps = {
      now: deps?.now ?? (() => new Date()),
      analytics: deps?.analytics ?? new AnalyticsService(),
      aiTools: deps?.aiTools ?? aiToolsService,
      portfolio: deps?.portfolio ?? portfolioAiToolsService,
      logger: deps?.logger ?? createServiceLogger('InsightsContext'),
    };
  }

  async build(userId: string): Promise<InsightsContext> {
    const now = civilDay(this.deps.now());
    const scope = asScope(userId);
    const dayOfMonth = now.getUTCDate();
    const daysInMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
    const focus: InsightFocus = dayOfMonth <= CLOSED_MONTH_UNTIL_DAY ? 'last_closed_month' : 'current_month';
    const period = resolvePeriod({ period: focus === 'current_month' ? 'current_month' : 'last_month' }, now);
    const month = period.from.getUTCMonth() + 1;
    const year = period.from.getUTCFullYear();

    const [overview, history, sources] = await Promise.all([
      this.deps.analytics.getOverview(scope, month, year),
      this.history(scope, now, period),
      this.secondarySources(scope, userId, period),
    ]);

    const income = overview.totalIncome;
    const expenses = overview.totalSpent;
    const net = fromCents(toCents(income) - toCents(expenses));
    const savingsRatePercent = income > 0 ? round1((net / income) * 100) : null;
    // Mesma regra dos sinais de ritmo: antes do dia 15 a projecao linear infla a despesa fixa.
    const projectedMonthExpenses =
      focus === 'current_month' && dayOfMonth >= PROJECTION_MIN_DAY ? round2((expenses / dayOfMonth) * daysInMonth) : null;
    const avgMonthlyExpenses = overview.changes.previousAverage;

    const signals = buildInsightSignals({
      focus,
      dayOfMonth,
      daysInMonth,
      income,
      expenses,
      net,
      savingsRatePercent,
      projectedMonthExpenses,
      avgMonthlyExpenses,
      budgets: overview.budgetAccuracy.map((budget) => ({
        category: aiText(budget.category, NAME_MAX),
        budgetLimit: budget.budgetLimit,
        actualSpent: budget.actualSpent,
        isOverBudget: budget.isOverBudget,
      })),
      categoryChanges: overview.changes.categories.map((change) => ({ ...change, category: aiText(change.category, NAME_MAX) })),
      buckets: overview.buckets,
      unclassifiedAmount: overview.unclassified.amount,
      subscriptions: overview.saasAnalysis.map((subscription) => ({
        name: aiText(subscription.name, NAME_MAX),
        lastAmount: subscription.lastAmount,
        previousAmount: subscription.previousAmount,
        status: subscription.status,
      })),
      ...sources,
    });

    return {
      period: {
        today: now.toISOString().slice(0, 10),
        dayOfMonth,
        daysInMonth,
        focus,
        label: focus === 'current_month'
          ? `${MONTH_NAMES[month - 1]} de ${year} (dia ${dayOfMonth} de ${daysInMonth})`
          : `${MONTH_NAMES[month - 1]} de ${year} (mês fechado)`,
        from: period.fromDate,
        to: period.toDate,
      },
      summary: {
        income,
        expenses,
        net,
        savingsRatePercent,
        projectedMonthExpenses,
        avgMonthlyExpenses,
        monthsOfHistory: history.monthsOfHistory,
        transactionCount: history.transactionCount,
      },
      signals,
    };
  }

  /**
   * Uma consulta so: transacoes por mes de fatura e dia nos ultimos 12 meses (o mes atual incluso). Da os
   * meses de competencia com movimento e a contagem do mes analisado. Algumas centenas de linhas.
   */
  private async history(scope: DataScope, now: Date, period: ResolvedPeriod) {
    const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (HISTORY_MONTHS - 1), 1));
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0, 23, 59, 59, 999));

    const rows = await prisma.transaction.groupBy({
      by: ['billingMonth', 'transactionDate'],
      where: andCompetence({ ...transactionScopeWhere(scope), ...COUNTED_IN_TOTALS }, { gte: from, lte: to }),
      _count: { _all: true },
    });

    const months = new Set<string>();
    let transactionCount = 0;
    for (const row of rows) {
      const month = competenceMonthOf(row);
      months.add(month);
      // O periodo analisado e sempre um mes inteiro.
      if (month === period.fromDate.slice(0, 7)) transactionCount += row._count._all;
    }

    return { monthsOfHistory: months.size, transactionCount };
  }

  /** Fontes que enriquecem o contexto mas nao podem derruba-lo: em falha, viram `null`. */
  private async secondarySources(scope: DataScope, userId: string, period: ResolvedPeriod) {
    const identity = { userId, scope: 'self' as const };
    const monthPeriod = { period: 'custom' as const, from: period.fromDate, to: period.toDate };
    const { aiTools, portfolio } = this.deps;

    const [merchants, largestExpenses, goals, creditCards, recurringMonthlyExpenses, financingMonthlyPayments, totalBalance, investmentsValue] =
      await Promise.all([
        this.optional('merchants', userId, async (): Promise<MerchantInput[]> => {
          const result = await aiTools.aggregateTransactions(scope, {
            ...identity,
            ...monthPeriod,
            type: 'expense',
            groupBy: 'merchant',
            topN: MERCHANTS_CONSIDERED,
            compareWithPreviousPeriod: true,
          });
          // Acima do topN, o ultimo grupo e o resto ("Outros (N itens)"), nao um estabelecimento.
          return result.groups.slice(0, MERCHANTS_CONSIDERED).map((group) => ({
            name: group.name,
            current: group.expenses,
            previous: 'previousTotal' in group && typeof group.previousTotal === 'number' ? group.previousTotal : 0,
          }));
        }),
        this.optional('large_expenses', userId, async (): Promise<ExpenseInput[]> => {
          const result = await aiTools.searchTransactions(scope, {
            ...identity,
            ...monthPeriod,
            type: 'expense',
            sortBy: 'amount_desc',
            // A busca ordena pelo valor cheio: a folga cobre as compras que foram estornadas.
            limit: LARGE_EXPENSES_CONSIDERED * 2,
          });
          return result.transactions
            .map((row) => ({
              description: row.description,
              amount: netAmount({ amount: row.amount, offsetAmount: row.refunded ?? 0 }),
              date: row.date,
            }))
            .filter((row) => row.amount > 0)
            .sort((a, b) => b.amount - a.amount)
            .slice(0, LARGE_EXPENSES_CONSIDERED);
        }),
        this.optional('goals', userId, async (): Promise<GoalInput[]> => {
          const result = await aiTools.goals(scope, { ...identity, status: 'active' });
          return result.goals.map((goal) => ({
            name: goal.name,
            percentage: goal.percentage,
            remaining: goal.remaining,
            overdue: goal.overdue,
            targetDate: goal.targetDate,
            ...('requiredMonthlyContribution' in goal && typeof goal.requiredMonthlyContribution === 'number'
              ? { requiredMonthlyContribution: goal.requiredMonthlyContribution }
              : {}),
          }));
        }),
        this.optional('credit_cards', userId, async (): Promise<CardInput[]> => {
          const result = await aiTools.creditCards(scope, identity);
          return result.cards.map((card) => ({ name: card.name, creditLimit: card.creditLimit, usedLimit: card.usedLimit }));
        }),
        this.optional('recurring', userId, async () => (await aiTools.recurring(scope)).totals.monthlyExpenses),
        this.optional('financings', userId, async () => (await portfolio.financings(scope, { ...identity, status: 'active' })).totals.monthlyPayments),
        this.optional('accounts', userId, async () => (await aiTools.accounts(scope)).totals.totalBalance),
        this.optional('investments', userId, async () => (await portfolio.investments(scope, { ...identity, groupBy: 'type' })).totals.currentValue),
      ]);

    return { merchants, largestExpenses, goals, creditCards, recurringMonthlyExpenses, financingMonthlyPayments, totalBalance, investmentsValue };
  }

  private async optional<T>(source: string, userId: string, load: () => Promise<T>): Promise<T | null> {
    try {
      return await load();
    } catch (err) {
      this.deps.logger.warn({ err, userId, source }, 'Insights context source unavailable; skipping its signals');
      return null;
    }
  }
}

export const insightsContextService = new InsightsContextService();
