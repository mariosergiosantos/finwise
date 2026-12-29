import type { Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { competenceMonthOf, competenceWhere } from '../../lib/competence-month';
import { ownedScopeWhere, scopeUserIds, transactionScopeWhere, type DataScope } from '../../lib/data-scope';
import { escapeLikePattern } from '../../lib/like-pattern';
import { sanitizeForAi } from '../../lib/merchant-key';
import { prisma } from '../../lib/prisma';
import { accountService, type AccountService } from '../accounts/account.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { GoalService } from '../goals/goal.service';
import { RecurringService } from '../recurring/recurring.service';
import { previousPeriod, resolvePeriod, type ResolvedPeriod } from './ai-tools.period';
import type {
  AggregateTransactionsArgs,
  BudgetsArgs,
  CategoriesArgs,
  CreditCardsArgs,
  GoalsArgs,
  OverviewArgs,
  SearchTransactionsArgs,
} from './ai-tools.schema';

/**
 * Consultas de leitura que o chat com os dados oferece a IA. Regras:
 * - todo valor e toda conta (soma, media, percentual, variacao) sao calculados AQUI, em centavos;
 *   a IA so redige a resposta;
 * - todo acesso a dados passa pelo escopo ja resolvido (`DataScope`): self, family ou membro;
 * - texto livre que volta para a IA (descricoes) passa por `sanitizeForAi` e e truncado;
 * - respostas compactas: o orquestrador ainda aplica um teto de bytes por resultado.
 */

/** Teto de linhas lidas por agregacao: acima disso o resultado vem marcado como `truncated`. */
export const MAX_AGGREGATE_ROWS = 20_000;
const MAX_LIST_ITEMS = 40;
const DESCRIPTION_MAX = 60;

export const normalizeName = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const toCents = (value: unknown): number => Math.round(Number(value) * 100);
/** Valor que conta: ja sem o que voltou por estorno ou devolucao. */
const netCents = (row: { amount?: unknown; offsetAmount?: unknown }): number => toCents(row.amount ?? 0) - toCents(row.offsetAmount ?? 0);
const fromCents = (cents: number): number => cents / 100;
export const round1 = (value: number): number => Math.round(value * 10) / 10;
export const dayOf = (date: Date | null | undefined): string | null => (date ? date.toISOString().slice(0, 10) : null);

/** Descricao segura para a IA: sem dados pessoais, sem quebras de linha, tamanho limitado. */
export function aiText(text: string | null | undefined, max = DESCRIPTION_MAX): string {
  const clean = sanitizeForAi(text ?? '')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function matchByName<T extends { name: string }>(rows: T[], wanted: string): T[] {
  const target = normalizeName(wanted);
  const exact = rows.filter((row) => normalizeName(row.name) === target);
  return exact.length > 0 ? exact : rows.filter((row) => normalizeName(row.name).includes(target));
}

/** Rotulo do dono do item na visao familiar; `undefined` na visao individual. */
export function ownerLabeler(scope: DataScope): (userId: string) => string | undefined {
  if (scope.mode === 'self') return () => undefined;

  const members = new Map(scope.sharedOwnerIds.map((id, index) => [id, `membro ${index + 1}`]));
  return (userId) => (userId === scope.requesterId ? 'você' : (members.get(userId) ?? 'membro'));
}

export const withOwner = (owner: string | undefined) => (owner ? { owner } : {});

interface ResolvedFilters {
  categoryIds?: string[];
  accountIds?: string[];
  warnings: string[];
  applied: { category?: string[]; account?: string[] };
}

interface Accumulator {
  incomeCents: number;
  expenseCents: number;
  count: number;
  previousMeasureCents: number;
}

type Measure = 'income' | 'expense';

/**
 * Como o mês é contado numa consulta: pela fatura do cartão (competência) ou pela data da compra. É decidido uma
 * vez, pelo período pedido, e vale para tudo o que a consulta faz, período anterior incluído.
 */
type MonthCriterion = 'competence' | 'purchase';

/** Só meses inteiros têm competência: `billingMonth` é o mês, sem dia. */
const criterionOf = (period: ResolvedPeriod): MonthCriterion => (period.monthAligned ? 'competence' : 'purchase');

function periodWhere(period: ResolvedPeriod, criterion: MonthCriterion): Prisma.TransactionWhereInput {
  const range = { gte: period.from, lte: period.to };
  return criterion === 'competence' ? competenceWhere(range) : { transactionDate: range };
}

const emptyAccumulator = (): Accumulator => ({ incomeCents: 0, expenseCents: 0, count: 0, previousMeasureCents: 0 });
const measureOf = (acc: Accumulator, measure: Measure): number => (measure === 'income' ? acc.incomeCents : acc.expenseCents);

interface AggregateRow {
  userId: string;
  type: 'income' | 'expense';
  amount: unknown;
  offsetAmount: unknown;
  transactionDate: Date;
  billingMonth: Date | null;
  merchantKey: string | null;
  description: string;
  category: { name: string } | null;
  subCategory: { name: string } | null;
  account: { name: string } | null;
}

export interface AiToolsDeps {
  accounts: Pick<AccountService, 'getSummary'>;
  analytics: Pick<AnalyticsService, 'getBudgetVariance'>;
  goals: Pick<GoalService, 'list' | 'getSummary'>;
  recurring: Pick<RecurringService, 'list'>;
  now: () => Date;
}

export class AiToolsService {
  private readonly deps: AiToolsDeps;

  constructor(deps?: Partial<AiToolsDeps>) {
    this.deps = {
      accounts: deps?.accounts ?? accountService,
      analytics: deps?.analytics ?? new AnalyticsService(),
      goals: deps?.goals ?? new GoalService(),
      recurring: deps?.recurring ?? new RecurringService(),
      now: deps?.now ?? (() => new Date()),
    };
  }

  // ─── Filtros ────────────────────────────────────────────────────────────────

  /** Nome vira id no servidor (a IA conhece nomes, nunca UUIDs). Sem correspondencia = aviso. */
  private async resolveFilters(scope: DataScope, args: { category?: string; account?: string }): Promise<ResolvedFilters> {
    const resolved: ResolvedFilters = { warnings: [], applied: {} };

    if (args.category) {
      const rows = await prisma.category.findMany({
        where: { OR: [{ isSystem: true }, { userId: { in: scopeUserIds(scope) } }] },
        select: { id: true, name: true },
      });
      const found = matchByName(rows, args.category);

      resolved.categoryIds = found.map((row) => row.id);
      resolved.applied.category = [...new Set(found.map((row) => row.name))];
      if (found.length === 0) {
        resolved.warnings.push(`Categoria "${aiText(args.category, 40)}" não encontrada. Consulte a lista de categorias para ver os nomes válidos.`);
      }
    }

    if (args.account) {
      const rows = await prisma.account.findMany({ where: ownedScopeWhere(scope), select: { id: true, name: true } });
      const found = matchByName(rows, args.account);

      resolved.accountIds = found.map((row) => row.id);
      resolved.applied.account = [...new Set(found.map((row) => row.name))];
      if (found.length === 0) {
        resolved.warnings.push(`Conta "${aiText(args.account, 40)}" não encontrada. Consulte a lista de contas para ver os nomes válidos.`);
      }
    }

    return resolved;
  }

  /** Mesmo criterio dos totais do app: fora transferencias e pagamentos de fatura; o mes segue `criterion`. */
  private buildWhere(
    scope: DataScope,
    period: ResolvedPeriod,
    args: { type?: 'income' | 'expense'; text?: string; minAmount?: number; maxAmount?: number },
    filters: ResolvedFilters,
    criterion: MonthCriterion,
  ): Prisma.TransactionWhereInput {
    const and: Prisma.TransactionWhereInput[] = [
      transactionScopeWhere(scope),
      COUNTED_IN_TOTALS,
      periodWhere(period, criterion),
    ];

    if (args.type) and.push({ type: args.type });
    if (filters.categoryIds) {
      and.push({ OR: [{ categoryId: { in: filters.categoryIds } }, { subCategoryId: { in: filters.categoryIds } }] });
    }
    if (filters.accountIds) and.push({ accountId: { in: filters.accountIds } });
    if (args.text) and.push({ description: { contains: escapeLikePattern(args.text), mode: 'insensitive' } });
    if (args.minAmount !== undefined || args.maxAmount !== undefined) {
      and.push({
        amount: {
          ...(args.minAmount !== undefined ? { gte: args.minAmount } : {}),
          ...(args.maxAmount !== undefined ? { lte: args.maxAmount } : {}),
        },
      });
    }

    return { AND: and };
  }

  private envelope(scope: DataScope, period?: ResolvedPeriod) {
    return { scopeMode: scope.mode, ...(period ? { period: { from: period.fromDate, to: period.toDate } } : {}) };
  }

  // ─── Transacoes ─────────────────────────────────────────────────────────────

  async searchTransactions(scope: DataScope, args: SearchTransactionsArgs) {
    const period = resolvePeriod(args, this.deps.now());
    const filters = await this.resolveFilters(scope, args);
    const where = this.buildWhere(scope, period, args, filters, criterionOf(period));
    const owner = ownerLabeler(scope);

    const orderBy: Prisma.TransactionOrderByWithRelationInput[] =
      args.sortBy === 'amount_desc'
        ? [{ amount: 'desc' }, { transactionDate: 'desc' }]
        : args.sortBy === 'amount_asc'
          ? [{ amount: 'asc' }, { transactionDate: 'desc' }]
          : [{ transactionDate: 'desc' }, { createdAt: 'desc' }];

    const [rows, grouped] = await Promise.all([
      // totals-filter: nao-se-aplica (listagem: o where vem de buildWhere, que ja aplica COUNTED_IN_TOTALS)
      prisma.transaction.findMany({
        where,
        orderBy,
        take: args.limit,
        select: {
          userId: true,
          description: true,
          amount: true,
          offsetAmount: true,
          type: true,
          transactionDate: true,
          billingMonth: true,
          installmentNumber: true,
          installmentsTotal: true,
          category: { select: { name: true } },
          subCategory: { select: { name: true } },
          account: { select: { name: true } },
        },
      }),
      // totals-filter: nao-se-aplica (o where vem de buildWhere, que ja aplica COUNTED_IN_TOTALS)
      prisma.transaction.groupBy({ by: ['type'], where, _sum: { amount: true, offsetAmount: true }, _count: { _all: true } }),
    ]);

    let expenseCents = 0;
    let incomeCents = 0;
    let totalCount = 0;
    for (const group of grouped) {
      totalCount += group._count._all;
      if (group.type === 'expense') expenseCents += netCents(group._sum);
      else incomeCents += netCents(group._sum);
    }

    return {
      ...this.envelope(scope, period),
      filters: filters.applied,
      warnings: filters.warnings,
      totalCount,
      totals: { expenses: fromCents(expenseCents), income: fromCents(incomeCents) },
      returned: rows.length,
      truncated: totalCount > rows.length,
      transactions: rows.map((row) => ({
        date: dayOf(row.transactionDate),
        ...(row.billingMonth ? { billingMonth: competenceMonthOf(row) } : {}),
        description: aiText(row.description),
        amount: Number(row.amount),
        // Quanto dela voltou por estorno ou devolucao: os totais ja descontam.
        ...(Number(row.offsetAmount ?? 0) > 0 ? { refunded: Number(row.offsetAmount) } : {}),
        type: row.type,
        category: row.category?.name ?? null,
        subcategory: row.subCategory?.name ?? null,
        account: row.account?.name ?? null,
        ...(row.installmentsTotal ? { installment: `${row.installmentNumber ?? '?'}/${row.installmentsTotal}` } : {}),
        ...withOwner(owner(row.userId)),
      })),
    };
  }

  private keyOf(
    row: AggregateRow,
    groupBy: AggregateTransactionsArgs['groupBy'],
    owner: (userId: string) => string | undefined,
    criterion: MonthCriterion,
  ): string {
    switch (groupBy) {
      case 'category':
        return row.category?.name ?? 'Sem categoria';
      case 'subcategory':
        return `${row.category?.name ?? 'Sem categoria'} / ${row.subCategory?.name ?? 'Sem subcategoria'}`;
      case 'account':
        return row.account?.name ?? 'Sem conta';
      case 'month':
        return criterion === 'competence' ? competenceMonthOf(row) : row.transactionDate.toISOString().slice(0, 7);
      case 'merchant':
        return aiText(row.merchantKey ?? row.description, 40) || 'Sem descrição';
      case 'owner':
        return owner(row.userId) ?? 'você';
    }
  }

  private async fetchAggregateRows(where: Prisma.TransactionWhereInput) {
    // totals-filter: nao-se-aplica (o where vem de buildWhere, que ja aplica COUNTED_IN_TOTALS)
    const rows = (await prisma.transaction.findMany({
      where,
      take: MAX_AGGREGATE_ROWS + 1,
      select: {
        userId: true,
        type: true,
        amount: true,
        offsetAmount: true,
        transactionDate: true,
        billingMonth: true,
        merchantKey: true,
        description: true,
        category: { select: { name: true } },
        subCategory: { select: { name: true } },
        account: { select: { name: true } },
      },
    })) as AggregateRow[];

    return { rows: rows.slice(0, MAX_AGGREGATE_ROWS), truncated: rows.length > MAX_AGGREGATE_ROWS };
  }

  private accumulate(
    rows: AggregateRow[],
    groupBy: AggregateTransactionsArgs['groupBy'],
    owner: (userId: string) => string | undefined,
    criterion: MonthCriterion,
  ) {
    const groups = new Map<string, Accumulator>();

    for (const row of rows) {
      const key = this.keyOf(row, groupBy, owner, criterion);
      const acc = groups.get(key) ?? emptyAccumulator();
      const cents = netCents(row);

      if (row.type === 'income') acc.incomeCents += cents;
      else acc.expenseCents += cents;
      acc.count += 1;
      groups.set(key, acc);
    }

    return groups;
  }

  async aggregateTransactions(scope: DataScope, args: AggregateTransactionsArgs) {
    const period = resolvePeriod(args, this.deps.now());
    const filters = await this.resolveFilters(scope, args);
    const owner = ownerLabeler(scope);
    const measure: Measure = args.type === 'income' ? 'income' : 'expense';

    const criterion = criterionOf(period);
    const current = await this.fetchAggregateRows(this.buildWhere(scope, period, args, filters, criterion));
    const groups = this.accumulate(current.rows, args.groupBy, owner, criterion);

    // O fluxo mensal nao compara grupo a grupo: cada mes ja e um periodo.
    let previous: ReturnType<AiToolsService['previousSummary']> | undefined;
    if (args.compareWithPreviousPeriod) {
      const prevPeriod = previousPeriod(period);
      // O anterior de um intervalo parcial pode cair em meses inteiros (01 a 30/12 -> novembro): segue o criterio
      // do atual, senao a compra da virada contaria nos dois ou em nenhum.
      const prevFetched = await this.fetchAggregateRows(this.buildWhere(scope, prevPeriod, args, filters, criterion));
      const prevGroups = this.accumulate(prevFetched.rows, args.groupBy, owner, criterion);

      for (const [key, acc] of groups) acc.previousMeasureCents = measureOf(prevGroups.get(key) ?? emptyAccumulator(), measure);
      previous = this.previousSummary(prevPeriod, prevGroups, groups, prevFetched.truncated);
    }

    let totalIncome = 0;
    let totalExpense = 0;
    let totalCount = 0;
    for (const acc of groups.values()) {
      totalIncome += acc.incomeCents;
      totalExpense += acc.expenseCents;
      totalCount += acc.count;
    }
    const totalMeasure = measure === 'income' ? totalIncome : totalExpense;

    const entries = [...groups.entries()];
    let shown: Array<[string, Accumulator]>;

    if (args.groupBy === 'month') {
      shown = entries.sort(([a], [b]) => a.localeCompare(b));
    } else {
      entries.sort(([, a], [, b]) => measureOf(b, measure) - measureOf(a, measure));
      shown = entries.slice(0, args.topN);

      if (entries.length > args.topN) {
        const rest = emptyAccumulator();
        for (const [, acc] of entries.slice(args.topN)) {
          rest.incomeCents += acc.incomeCents;
          rest.expenseCents += acc.expenseCents;
          rest.count += acc.count;
          rest.previousMeasureCents += acc.previousMeasureCents;
        }
        shown.push([`Outros (${entries.length - args.topN} itens)`, rest]);
      }
    }

    return {
      ...this.envelope(scope, period),
      groupBy: args.groupBy,
      measure: measure === 'income' ? 'income' : 'expenses',
      filters: filters.applied,
      warnings: filters.warnings,
      truncated: current.truncated,
      totals: {
        income: fromCents(totalIncome),
        expenses: fromCents(totalExpense),
        net: fromCents(totalIncome - totalExpense),
        count: totalCount,
      },
      ...(previous ? { previousPeriod: previous } : {}),
      groups: shown.map(([name, acc]) => {
        const value = measureOf(acc, measure);
        return {
          name,
          income: fromCents(acc.incomeCents),
          expenses: fromCents(acc.expenseCents),
          net: fromCents(acc.incomeCents - acc.expenseCents),
          count: acc.count,
          percentOfTotal: totalMeasure > 0 ? round1((value / totalMeasure) * 100) : 0,
          ...(args.compareWithPreviousPeriod && args.groupBy !== 'month'
            ? {
                previousTotal: fromCents(acc.previousMeasureCents),
                deltaAmount: fromCents(value - acc.previousMeasureCents),
                deltaPercent: acc.previousMeasureCents > 0 ? round1(((value - acc.previousMeasureCents) / acc.previousMeasureCents) * 100) : null,
              }
            : {}),
        };
      }),
    };
  }

  private previousSummary(
    period: ResolvedPeriod,
    prevGroups: Map<string, Accumulator>,
    currentGroups: Map<string, Accumulator>,
    truncated: boolean,
  ) {
    let income = 0;
    let expenses = 0;
    for (const acc of prevGroups.values()) {
      income += acc.incomeCents;
      expenses += acc.expenseCents;
    }

    let currentIncome = 0;
    let currentExpenses = 0;
    for (const acc of currentGroups.values()) {
      currentIncome += acc.incomeCents;
      currentExpenses += acc.expenseCents;
    }

    const delta = (now: number, before: number) => (before > 0 ? round1(((now - before) / before) * 100) : null);

    return {
      from: period.fromDate,
      to: period.toDate,
      truncated,
      income: fromCents(income),
      expenses: fromCents(expenses),
      net: fromCents(income - expenses),
      incomeDeltaPercent: delta(currentIncome, income),
      expensesDeltaPercent: delta(currentExpenses, expenses),
    };
  }

  // ─── Visao geral ────────────────────────────────────────────────────────────

  async overview(scope: DataScope, args: OverviewArgs) {
    const period = resolvePeriod(args, this.deps.now());
    const budgetMonth = period.to.getUTCMonth() + 1;
    const budgetYear = period.to.getUTCFullYear();

    const [spending, variance, goals, accounts] = await Promise.all([
      this.aggregateTransactions(scope, { ...args, groupBy: 'category', topN: 5, compareWithPreviousPeriod: false }),
      this.deps.analytics.getBudgetVariance(scope, budgetMonth, budgetYear),
      this.deps.goals.getSummary(scope),
      this.deps.accounts.getSummary(scope),
    ]);

    const { income, expenses, net } = spending.totals;

    return {
      ...this.envelope(scope, period),
      truncated: spending.truncated,
      totals: { income, expenses, net, savingsRatePercent: income > 0 ? round1((net / income) * 100) : null },
      topExpenseCategories: spending.groups
        .filter((group) => group.expenses > 0)
        .map(({ name, expenses: total, percentOfTotal }) => ({ name, total, percentOfTotal })),
      budgets: {
        month: `${budgetYear}-${String(budgetMonth).padStart(2, '0')}`,
        count: variance.length,
        overBudget: variance
          .filter((budget) => budget.isOverBudget)
          .slice(0, 5)
          .map((budget) => ({ category: budget.category, limit: budget.budgetLimit, spent: budget.actualSpent })),
      },
      goals: {
        active: goals.activeCount,
        completed: goals.completedCount,
        totalCurrentAmount: goals.totalCurrentAmount,
        totalTargetAmount: goals.totalTargetAmount,
      },
      balances: { totalBalance: accounts.totalBalance, creditCardDebt: accounts.creditCardDebt },
    };
  }

  // ─── Categorias, orcamentos, metas ──────────────────────────────────────────

  async categories(scope: DataScope, args: CategoriesArgs) {
    const userId = scope.requesterId;
    const [all, hidden] = await Promise.all([
      prisma.category.findMany({ where: { OR: [{ isSystem: true }, { userId }] }, orderBy: { name: 'asc' } }),
      prisma.userCategoryVisibility.findMany({ where: { userId, hidden: true }, select: { categoryId: true } }),
    ]);
    const hiddenIds = new Set(hidden.map((row) => row.categoryId));

    const parents = all.filter((category) => !category.parentId && !hiddenIds.has(category.id));
    const categories = parents
      .filter((parent) => !args.kind || !parent.transactionType || parent.transactionType === args.kind)
      .map((parent) => ({
        name: parent.name,
        kind: parent.transactionType ?? 'both',
        subcategories: all.filter((child) => child.parentId === parent.id && !hiddenIds.has(child.id)).map((child) => child.name),
      }));

    return { ...this.envelope(scope), categories };
  }

  async budgets(scope: DataScope, args: BudgetsArgs) {
    const now = this.deps.now();
    const month = args.month ?? now.getUTCMonth() + 1;
    const year = args.year ?? now.getUTCFullYear();
    const variance = await this.deps.analytics.getBudgetVariance(scope, month, year);

    let limitCents = 0;
    let spentCents = 0;
    for (const budget of variance) {
      limitCents += toCents(budget.budgetLimit);
      spentCents += toCents(budget.actualSpent);
    }

    return {
      ...this.envelope(scope),
      month: `${year}-${String(month).padStart(2, '0')}`,
      totals: { limit: fromCents(limitCents), spent: fromCents(spentCents), remaining: fromCents(limitCents - spentCents) },
      budgets: variance.slice(0, MAX_LIST_ITEMS).map((budget) => ({
        category: budget.category,
        limit: budget.budgetLimit,
        spent: budget.actualSpent,
        remaining: budget.remaining,
        percentUsed: round1(budget.variancePercentage),
        overBudget: budget.isOverBudget,
      })),
    };
  }

  async goals(scope: DataScope, args: GoalsArgs) {
    const goals = await this.deps.goals.list(scope, args.status, args.status === 'archived');
    const owner = ownerLabeler(scope);

    return {
      ...this.envelope(scope),
      goals: goals.slice(0, MAX_LIST_ITEMS).map((goal) => {
        const monthsLeft = goal.daysRemaining !== null && goal.daysRemaining > 0 ? Math.max(1, Math.ceil(goal.daysRemaining / 30)) : null;
        const accumulating = goal.type === 'savings' || goal.type === 'debt_payoff';

        return {
          name: aiText(goal.name),
          type: goal.type,
          status: goal.status,
          target: goal.targetAmount,
          current: goal.currentAmount,
          percentage: round1(goal.percentage),
          remaining: goal.remainingAmount,
          targetDate: dayOf(goal.targetDate),
          daysRemaining: goal.daysRemaining,
          overdue: goal.isOverdue,
          ...(goal.status === 'active' && accumulating && monthsLeft && goal.remainingAmount > 0
            ? { requiredMonthlyContribution: fromCents(Math.ceil((toCents(goal.remainingAmount) / monthsLeft))) }
            : {}),
          ...withOwner(owner(goal.userId)),
        };
      }),
    };
  }

  // ─── Contas e cartoes ───────────────────────────────────────────────────────

  async accounts(scope: DataScope) {
    const summary = await this.deps.accounts.getSummary(scope);
    const owner = ownerLabeler(scope);

    return {
      ...this.envelope(scope),
      totals: { totalBalance: summary.totalBalance, creditCardDebt: summary.creditCardDebt },
      accounts: summary.accounts.slice(0, MAX_LIST_ITEMS).map((account) => ({
        name: aiText(account.name),
        type: account.type,
        institution: account.institutionName ? aiText(account.institutionName) : null,
        balance: account.balance,
        sharedWithFamily: account.sharedWithFamily,
        ...(account.type === 'credit_card'
          ? {
              creditLimit: account.creditLimit,
              availableCreditLimit: account.availableCreditLimit,
              lastFour: account.lastFour,
              closeDate: dayOf(account.closeDate),
              dueDate: dayOf(account.dueDate),
            }
          : {}),
        ...withOwner(owner(account.userId)),
      })),
    };
  }

  /**
   * Fatura: a do banco quando conectado (ultima fechada + estimativa da aberta); em qualquer
   * cartao, as compras da fatura do mes corrente, calculadas das transacoes (aproximacao, nao a fatura).
   */
  async creditCards(scope: DataScope, args: CreditCardsArgs) {
    const summary = await this.deps.accounts.getSummary(scope);
    const owner = ownerLabeler(scope);
    const cards = summary.accounts.filter((account) => account.type === 'credit_card');
    const selected = args.account ? matchByName(cards, args.account) : cards;
    const monthPeriod = resolvePeriod({ period: 'current_month' }, this.deps.now());

    const purchases = selected.length
      ? await prisma.transaction.groupBy({
          by: ['accountId'],
          where: {
            AND: [
              transactionScopeWhere(scope),
              COUNTED_IN_TOTALS,
              { type: 'expense' },
              { accountId: { in: selected.map((card) => card.id) } },
              periodWhere(monthPeriod, criterionOf(monthPeriod)),
            ],
          },
          _sum: { amount: true, offsetAmount: true },
        })
      : [];
    const purchasesByCard = new Map(purchases.map((row) => [row.accountId, fromCents(netCents(row._sum))]));

    return {
      ...this.envelope(scope, monthPeriod),
      warnings: args.account && selected.length === 0 ? [`Cartão "${aiText(args.account, 40)}" não encontrado.`] : [],
      cards: selected.map((card) => {
        const overview = summary.creditCards.find((item) => item.accountId === card.id);

        return {
          name: aiText(card.name),
          lastFour: card.lastFour,
          connectedToBank: overview?.connected ?? false,
          creditLimit: overview?.creditLimit ?? card.creditLimit,
          availableCreditLimit: overview?.availableCreditLimit ?? card.availableCreditLimit,
          usedLimit: overview?.usedLimit ?? null,
          outstanding: overview?.outstanding ?? null,
          lastClosedBill: overview?.lastClosedBill ?? null,
          openBill: overview?.openBill ?? null,
          currentMonthPurchases: purchasesByCard.get(card.id) ?? 0,
          closeDate: dayOf(card.closeDate),
          dueDate: dayOf(card.dueDate),
          ...withOwner(owner(card.userId)),
        };
      }),
    };
  }

  /** Lancamentos fixos e parcelados: so os do proprio usuario (a visao familiar nao os compartilha). */
  async recurring(scope: DataScope) {
    const rules = await this.deps.recurring.list(scope.requesterId);
    const active = rules.filter((rule) => rule.active);

    let monthlyExpenseCents = 0;
    let monthlyIncomeCents = 0;
    for (const rule of active) {
      if (rule.type === 'expense') monthlyExpenseCents += toCents(rule.amount);
      else monthlyIncomeCents += toCents(rule.amount);
    }

    return {
      ...this.envelope(scope),
      note: scope.mode === 'self' ? undefined : 'Lançamentos fixos são pessoais: mostrando só os do próprio usuário.',
      totals: { monthlyExpenses: fromCents(monthlyExpenseCents), monthlyIncome: fromCents(monthlyIncomeCents), activeCount: active.length },
      recurring: active.slice(0, MAX_LIST_ITEMS).map((rule) => ({
        description: aiText(rule.description),
        amount: rule.amount,
        type: rule.type,
        category: rule.category,
        account: rule.account,
        dayOfMonth: rule.dayOfMonth,
        nextDueDate: dayOf(rule.nextDueDate),
        ...(rule.totalInstallments
          ? { installments: { total: rule.totalInstallments, generated: rule.generated, remaining: Math.max(0, rule.totalInstallments - rule.generated) } }
          : {}),
      })),
    };
  }
}

export const aiToolsService = new AiToolsService();
