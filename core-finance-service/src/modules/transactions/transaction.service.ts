import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { Prisma, TransactionStatus, TransactionType } from '@prisma/client';
import { z } from 'zod';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertAccountsAcceptManualEntries, assertAccountsOwnedBy } from '../../lib/account-ownership';
import { asScope, ownedScopeWhere, transactionScopeWhere, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { FileParser } from '../../lib/file-parser';
import { escapeLikePattern } from '../../lib/like-pattern';
import { merchantKey } from '../../lib/merchant-key';
import { calendarDateTimeToDate, mergeCalendarDateTime } from '../../lib/calendar-date-time';
import { countsTowardMonthlyQuota, countTransactionsInMonth, yearMonthOfDate } from '../../lib/plan-usage';
import { cardBilling, loadCardCycles, type CardBilling } from '../accounts/card-billing';
import { automaticBilling } from '../accounts/billing-recalculation';
import { dueDateForBillingMonth, effectiveCycle, type CardCycleSource } from '../accounts/card-cycle';
import { andCompetence } from '../../lib/competence-month';
import { resolveImportedInstallment } from './installment-import';
import { netAmount } from '../../lib/net-amount';
import { prisma } from '../../lib/prisma';
import { BudgetAlertService } from '../budgets/budget-alert.service';
import { CategoryService } from '../categories/category.service';
import { InvoiceParserService } from '../invoices/invoice.parser.service';
import type { AiTransaction, ExistingCategory } from '../../lib/ai-service.client';
import { aiServiceClient } from '../../lib/ai-service.client';
import { categorizationRuleService } from '../categorization/categorization-rule.service';
import { transactionCategorizer } from '../categorization/transaction-categorizer';
import { goalService } from '../goals/goal.service';
import { investmentMovementService } from '../investments/investment-movement.service';
import { refundService } from '../refunds/refund.service';
import { transferDetectionService } from '../transfer-detection/transfer-detection.service';
import { AUTO_DETECTION_WINDOW_DAYS } from '../transfer-detection/transfer-detection.constants';
import { invoiceMonthWhere, listRangeFilter } from './invoice-month';
import { listOrderBy } from './transaction-sort';
import type { ExportableTransaction } from './transaction-csv';
import { MAX_DESCRIPTION_LENGTH } from './transaction.schema';
import type { bulkImportedFileSchema, listTransactionsSchema, transactionSchema, updateTransactionSchema } from './transaction.schema';

const ANALYTICS_TRANSACTION_LIMIT = 500;

/** Abaixo disso a sugestao da IA entra na fila "A revisar". */
export const REVIEW_CONFIDENCE_THRESHOLD = 0.7;

const NEEDS_REVIEW_WHERE: Prisma.TransactionWhereInput = {
  categorySource: 'ai',
  categoryConfidence: { lt: REVIEW_CONFIDENCE_THRESHOLD },
};

/** Teto de linhas por exportacao: protege a memoria do servico; acima disso o usuario filtra por periodo. */
export const EXPORT_TRANSACTION_LIMIT = 50_000;

type ListFilters = z.infer<typeof listTransactionsSchema>;

/** Filtros da listagem, compartilhados por list, summary e export: o que se exporta e o que se ve. */
function applyListFilters(where: Prisma.TransactionWhereInput, filters: ListFilters): Prisma.TransactionWhereInput {
  const { category_id, sub_category_id, account_id, status, search, type, needs_review, include_excluded, view } = filters;
  // Padrao (reference): mes da fatura; sem ele, o da compra. `purchase` conta pela data da compra e `invoice`
  // pelo vencimento, para conferir o total de uma fatura do cartao com o do banco.
  const range = listRangeFilter(filters);

  if (range) {
    if (view === 'invoice') {
      // O escopo familiar ja usa OR no topo do filtro: a condicao da fatura entra por AND.
      where.AND = [...(Array.isArray(where.AND) ? where.AND : where.AND ? [where.AND] : []), invoiceMonthWhere(range)];
    } else if (view === 'purchase') {
      where.transactionDate = range;
    } else {
      Object.assign(where, andCompetence(where, range));
    }
  }

  if (category_id) where.categoryId = category_id;
  if (sub_category_id) where.subCategoryId = sub_category_id;
  if (account_id) where.accountId = account_id;
  if (status) where.status = status;
  if (type) where.type = type;
  if (search) where.description = { contains: escapeLikePattern(search), mode: 'insensitive' };
  if (needs_review) Object.assign(where, NEEDS_REVIEW_WHERE);
  // Fora dos totais entram por padrao; a pessoa pode pedir so o que conta (include_excluded=false).
  if (include_excluded === 'false') where.excludedFromTotals = false;

  return where;
}

/**
 * Vencimento da fatura do banco; sem ela, ou com o mes ajustado a mao, o calculado pelo mes da fatura e pelo ciclo.
 * Nunca o `billingDate`.
 */
function invoiceDueDateOf(row: {
  billingMonth?: Date | null;
  billingMonthLockedAt?: Date | null;
  bill?: { dueDate: Date } | null;
  account?: CardCycleSource | null;
}): Date | null {
  if (row.bill && !row.billingMonthLockedAt) return row.bill.dueDate;
  const cycle = row.account ? effectiveCycle(row.account) : null;
  if (!cycle || !row.billingMonth) return null;
  return new Date(dueDateForBillingMonth(row.billingMonth.toISOString().slice(0, 10), cycle));
}

/** A transação gravada, com o que o recálculo da fatura precisa saber dela. */
type ExistingForBilling = Prisma.TransactionGetPayload<{
  include: { bill: { select: { dueDate: true } }; recurring: { select: { startDate: true; totalInstallments: true } } };
}>;

type CategoryInput = {
  categoryId?: string | null;
  subCategoryId?: string | null;
  category?: string | null;
  subCategory?: string | null;
};

export type LimitReachedResult = {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
  remaining?: number;
};

export type ValidationErrorResult = {
  validationError: true;
  message: string;
  index?: number;
};

export type BulkResult = {
  count: number;
  /** So quando o lote veio com `importedFile`: o registro criado junto, no mesmo `$transaction`. */
  importedFileId?: string;
};

export type UploadResult = {
  transactionId: string;
  description: string;
  suggestedCategory?: string;
  suggestedSubCategory?: string;
  confidence?: number;
};

export type Log = {
  info: (data: unknown, message?: string) => void;
  debug: (data: unknown, message?: string) => void;
  warn: (data: unknown, message?: string) => void;
  error: (data: unknown, message?: string) => void;
};

const NOOP_LOG: Log = { info: () => {}, debug: () => {}, warn: () => {}, error: () => {} };

/** Teto da janela da deteccao apos o lote: extrato muito antigo nao varre o historico inteiro do usuario. */
export const MAX_IMPORT_DETECTION_DAYS = 400;

/**
 * Janela da deteccao apos importar: a padrao, alargada ate o lancamento mais antigo do lote (extrato de meses atras
 * tambem precisa parear a fatura com o pagamento), com teto. A deteccao recebe os ids do lote, entao so procura
 * parceiras das linhas novas: a janela larga nao remarca pares antigos sem relacao com o arquivo.
 */
function detectionWindowDays(rows: Prisma.TransactionCreateManyInput[], now: Date): number {
  const oldest = Math.min(...rows.map((row) => new Date(row.transactionDate as Date | string).getTime()));
  const days = Math.floor((now.getTime() - oldest) / 86_400_000) + 1;
  return Math.min(MAX_IMPORT_DETECTION_DAYS, Math.max(AUTO_DETECTION_WINDOW_DAYS, days));
}

/** Confianca minima (0-1) para uma sugestao da IA aceita pelo usuario virar regra de categorizacao. */
export const AI_LEARN_MIN_CONFIDENCE = 0.8;

const LINKED_ROW = { id: true, description: true, transactionDate: true } as const;
type LinkedRow = { id: string; description: string; transactionDate: Date };

/** Estornos da linha para a tela: `refundOf` = o que ela desfaz; `refundedBy` = o que a desfez. */
function linkedRows(
  row: { refundOf?: Array<{ amount: unknown; original: LinkedRow }>; refundedBy?: Array<{ amount: unknown; refund: LinkedRow }> },
  isOwner: boolean,
) {
  // O papel da linha nao identifica nada: quem ve o item de outra pessoa da familia precisa dele para ler o selo.
  const refundRole = row.refundOf?.length ? ('refund' as const) : row.refundedBy?.length ? ('original' as const) : null;
  if (!isOwner) return { refundRole, refundOf: [], refundedBy: [] };
  const toDto = (amount: unknown, linked: LinkedRow) => ({
    id: linked.id,
    description: linked.description,
    date: linked.transactionDate,
    amount: Number(amount),
  });
  return {
    refundRole,
    refundOf: (row.refundOf ?? []).map((link) => toDto(link.amount, link.original)),
    refundedBy: (row.refundedBy ?? []).map((link) => toDto(link.amount, link.refund)),
  };
}

export class TransactionService {
  private readonly parserService = new InvoiceParserService();
  private readonly categoryService = new CategoryService();
  private readonly budgetAlertService = new BudgetAlertService();

  private normalizeCategoryName(value?: string | null): string | undefined {
    return value
      ?.trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  private resolveCategoryFields(input: CategoryInput, categories: ExistingCategory[]) {
    const byId = new Map(categories.map((category) => [category.id, category]));
    const parentByName = new Map(
      categories
        .filter((category) => !category.parent_id)
        .map((category) => [this.normalizeCategoryName(category.name), category]),
    );
    const subByParentAndName = new Map(
      categories
        .filter((category) => category.parent_id)
        .map((category) => [`${category.parent_id}:${this.normalizeCategoryName(category.name)}`, category]),
    );
    const subByName = new Map(
      categories
        .filter((category) => category.parent_id)
        .map((category) => [this.normalizeCategoryName(category.name), category]),
    );
    const fallbackCategory = parentByName.get(this.normalizeCategoryName('Outros'));
    // "Não Classificado" e o nome oficial; o antigo ("Outros/Não Classificado") ainda existe em bancos
    // que nao rodaram a migration de revisao das categorias padrao.
    const fallbackSubCategory = fallbackCategory
      ? subByParentAndName.get(`${fallbackCategory.id}:${this.normalizeCategoryName('Não Classificado')}`)
        ?? subByParentAndName.get(`${fallbackCategory.id}:${this.normalizeCategoryName('Outros/Não Classificado')}`)
      : undefined;

    let categoryId = input.categoryId && byId.has(input.categoryId)
      ? input.categoryId
      : undefined;
    let subCategoryId = input.subCategoryId && byId.has(input.subCategoryId)
      ? input.subCategoryId
      : undefined;

    if (!categoryId) {
      const category = parentByName.get(this.normalizeCategoryName(input.category));
      categoryId = category?.id;
    }

    if (!categoryId) {
      const subCategory = subByName.get(this.normalizeCategoryName(input.subCategory));
      categoryId = subCategory?.parent_id ?? undefined;
      subCategoryId = subCategory?.id ?? subCategoryId;
    }

    if (!categoryId && input.category !== undefined) {
      categoryId = fallbackCategory?.id;
      subCategoryId = fallbackSubCategory?.id;
    }

    if (subCategoryId) {
      const subCategory = byId.get(subCategoryId);
      if (!subCategory?.parent_id || (categoryId && subCategory.parent_id !== categoryId)) {
        subCategoryId = undefined;
      }
    }

    if (!subCategoryId && categoryId) {
      const subCategory = subByParentAndName.get(`${categoryId}:${this.normalizeCategoryName(input.subCategory)}`);
      subCategoryId = subCategory?.id;
    }

    return {
      categoryId: categoryId ?? null,
      subCategoryId: subCategoryId ?? null,
    };
  }

  /**
   * Recusa (400) o id de categoria que nao existe ou e de outro usuario e a subcategoria que nao e filha da
   * categoria escolhida. Sem isto o `resolveCategoryFields` descartava o id em silencio e o lancamento ficava
   * sem categoria (TX-03). `null` e uma escolha valida ("sem categoria"); so id informado e conferido.
   */
  private assertCategoryIdsKnown(
    input: { categoryId?: string | null; subCategoryId?: string | null },
    categories: ExistingCategory[],
  ): void {
    const byId = new Map(categories.map((category) => [category.id, category]));
    const { categoryId, subCategoryId } = input;

    if (categoryId && !byId.has(categoryId)) {
      throw Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 });
    }
    if (!subCategoryId) return;

    const subCategory = byId.get(subCategoryId);
    if (!subCategory) {
      throw Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 });
    }
    if (!subCategory.parent_id || (categoryId && subCategory.parent_id !== categoryId)) {
      throw Object.assign(new Error('A subcategoria não pertence à categoria escolhida.'), { statusCode: 400 });
    }
  }

  /** Confere a escolha de categoria antes de gravar (criar, editar, lote). */
  async assertCategoryChoice(
    userId: string,
    input: { categoryId?: string | null; subCategoryId?: string | null },
  ): Promise<void> {
    if (!input.categoryId && !input.subCategoryId) return;
    this.assertCategoryIdsKnown(input, await this.categoryService.findAll(userId));
  }

  private hasRequiredCategoryPair(fields: { categoryId: string | null; subCategoryId: string | null }): boolean {
    return Boolean(fields.categoryId && fields.subCategoryId);
  }

  async list(userIdOrScope: string | DataScope, filters: ListFilters) {
    const { page, limit } = filters;
    const skip = (page - 1) * limit;

    const scope = asScope(userIdOrScope);
    const where = applyListFilters(transactionScopeWhere(scope), filters);

    // totals-filter: nao-se-aplica (listagem: mostra tudo, com o valor cheio e o abatido)
    const [data, count] = await Promise.all([
      prisma.transaction.findMany({
        where,
        orderBy: listOrderBy(filters),
        skip,
        take: limit,
        include: {
          category: { select: { id: true, name: true } },
          subCategory: { select: { id: true, name: true } },
          account: { select: { id: true, name: true, type: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true } },
          bill: { select: { dueDate: true } },
          refundOf: { select: { amount: true, original: { select: LINKED_ROW } } },
          refundedBy: { select: { amount: true, refund: { select: LINKED_ROW } } },
        },
      }),
      prisma.transaction.count({ where }),
    ]);

    const result = data.map(({ bill, account, ...transaction }) => ({
      ...transaction,
      // Os dados do ciclo e a fatura so servem para o vencimento: a resposta mantem o formato da conta.
      account: account && { id: account.id, name: account.name, type: account.type },
      date: transaction.transactionDate,
      amount: Number(transaction.amount),
      offsetAmount: Number(transaction.offsetAmount ?? 0),
      // O outro lado pode estar numa conta que o familiar nao compartilhou: so o dono ve qual e.
      ...linkedRows(transaction, transaction.userId === scope.requesterId),
      invoiceDueDate: invoiceDueDateOf({
        billingMonth: transaction.billingMonth,
        billingMonthLockedAt: transaction.billingMonthLockedAt,
        bill,
        account,
      }),
    }));

    return { data: result, meta: { page, limit, total: count } };
  }

  /** Linhas para exportar em CSV: mesmos filtros e mesma ordem da listagem, sem paginacao (ate o teto). */
  async exportRows(
    userIdOrScope: string | DataScope,
    filters: ListFilters,
  ): Promise<{ rows: ExportableTransaction[]; truncated: boolean }> {
    const where = applyListFilters(transactionScopeWhere(asScope(userIdOrScope)), filters);

    // totals-filter: nao-se-aplica (exportacao: mesmos filtros da listagem, mostra tudo)
    const rows = await prisma.transaction.findMany({
      where,
      orderBy: listOrderBy(filters),
      // Uma a mais que o teto, so para saber se havia mais (e avisar), sem contar tudo.
      take: EXPORT_TRANSACTION_LIMIT + 1,
      select: {
        description: true,
        amount: true,
        type: true,
        status: true,
        transactionDate: true,
        billingDate: true,
        billingMonth: true,
        billingMonthLockedAt: true,
        installmentNumber: true,
        installmentsTotal: true,
        transferGroupId: true,
        goalContributionId: true,
        investmentMovementId: true,
        category: { select: { name: true } },
        subCategory: { select: { name: true } },
        account: { select: { name: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true } },
      },
    });

    const truncated = rows.length > EXPORT_TRANSACTION_LIMIT;
    return {
      rows: rows.slice(0, EXPORT_TRANSACTION_LIMIT).map((row) => ({
        ...row,
        amount: Number(row.amount),
        // Mes ajustado a mao: o vencimento gravado e o de antes do ajuste.
        ...(row.billingMonthLockedAt ? { billingDate: invoiceDueDateOf(row) ?? row.billingDate } : {}),
      })),
      truncated,
    };
  }

  async getAnalytics(userIdOrScope: string | DataScope) {
    const data = await prisma.transaction.findMany({
      where: { ...transactionScopeWhere(asScope(userIdOrScope)), ...COUNTED_IN_TOTALS },
      orderBy: { transactionDate: 'desc' },
      take: ANALYTICS_TRANSACTION_LIMIT,
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
      },
    });

    const result = data.map((transaction) => ({
      id: transaction.id,
      userId: transaction.userId,
      description: transaction.description,
      amount: netAmount(transaction),
      type: transaction.type,
      category: transaction.category,
      subCategory: transaction.subCategory,
      transactionDate: transaction.transactionDate,
      status: transaction.status,
    }));

    return { data: result };
  }

  /**
   * Totais do mes (padrao: o atual). O painel navega entre meses e compara com o anterior.
   * Antes so existia o mes atual e sem limite superior: lancamento datado de um mes futuro
   * entrava nos totais de hoje.
   */
  async stats(userIdOrScope: string | DataScope, month?: number, year?: number) {
    const now = new Date();
    const targetMonth = month ?? now.getMonth() + 1;
    const targetYear = year ?? now.getFullYear();
    const startOfMonth = new Date(Date.UTC(targetYear, targetMonth - 1, 1));
    const endOfMonth = new Date(Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999));

    const data = await prisma.transaction.findMany({
      where: andCompetence(
        { ...transactionScopeWhere(asScope(userIdOrScope)), ...COUNTED_IN_TOTALS },
        { gte: startOfMonth, lte: endOfMonth },
      ),
      select: { amount: true, offsetAmount: true, type: true, status: true },
    });

    const income = data.filter((transaction) => transaction.type === 'income').reduce((sum, transaction) => sum + netAmount(transaction), 0);
    const expenses = data.filter((transaction) => transaction.type === 'expense').reduce((sum, transaction) => sum + netAmount(transaction), 0);

    // Mes corrente: o ritmo de gasto e a projecao usam os dias que ja passaram. Mes fechado: o
    // mes inteiro (a projecao e o proprio total).
    const daysInMonth = new Date(targetYear, targetMonth, 0).getDate();
    const isCurrentMonth = targetMonth === now.getMonth() + 1 && targetYear === now.getFullYear();
    const isFutureMonth = targetYear * 12 + targetMonth > now.getFullYear() * 12 + now.getMonth() + 1;
    const elapsedDays = isCurrentMonth ? now.getDate() : isFutureMonth ? 1 : daysInMonth;
    const dailyBurnRate = expenses / elapsedDays;
    const projectedExpenses = dailyBurnRate * daysInMonth;

    return {
      income_cents: Math.round(income * 100),
      expenses_cents: Math.round(expenses * 100),
      balance_cents: Math.round((income - expenses) * 100),
      burn_rate: {
        daily_avg_cents: Math.round(dailyBurnRate * 100),
        projected_month_cents: Math.round(projectedExpenses * 100),
      },
    };
  }

  async summary(userIdOrScope: string | DataScope, filters: ListFilters) {
    const scope = asScope(userIdOrScope);

    const where = applyListFilters({ ...transactionScopeWhere(scope), ...COUNTED_IN_TOTALS }, filters);

    // A fila de revisao e do proprio usuario (itens de outros membros da familia sao so leitura) e
    // segue os mesmos filtros da lista, periodo incluido: o numero do botao e o que a lista mostra.
    const needsReviewCount = await prisma.transaction.count({
      where: applyListFilters({ userId: scope.requesterId }, { ...filters, needs_review: 'true' }),
    });

    // totals-filter: nao-se-aplica (o where ja inclui COUNTED_IN_TOTALS (montado acima))
    const data = await prisma.transaction.findMany({
      where,
      select: {
        amount: true,
        offsetAmount: true,
        type: true,
        category: { select: { name: true } },
      },
    });
    // Na fatura vale o valor cheio: a compra e o credito do estorno aparecem os dois no papel do banco.
    const fullAmount = (row: (typeof data)[number]) => Number(row.amount);
    const valueOf = filters.view === 'invoice' ? fullAmount : netAmount;
    const sumOf = (type: 'income' | 'expense', value: typeof fullAmount) =>
      data.filter((transaction) => transaction.type === type).reduce((sum, transaction) => sum + value(transaction), 0);

    const totalExpenses = sumOf('expense', valueOf);
    const totalIncome = sumOf('income', valueOf);
    const balance = totalIncome - totalExpenses;

    const categoryMap = data.reduce((accumulator, transaction) => {
      const category = transaction.category?.name ?? 'Outros';
      const current = accumulator[category] ?? { income: 0, expense: 0 };
      const amount = valueOf(transaction);
      if (transaction.type === 'income') {
        current.income += amount;
      } else {
        current.expense += amount;
      }
      accumulator[category] = current;
      return accumulator;
    }, {} as Record<string, { income: number; expense: number }>);

    const categoryBreakdown = Object.entries(categoryMap)
      .map(([name, { income, expense }]) => ({
        name,
        total: income + expense,
        income,
        expense,
      }))
      .sort((a, b) => b.total - a.total);

    // Despesas menos creditos/estornos e o total da fatura (o pagamento fica fora dos totais). Fora da visao
    // `invoice`, so com um cartao e um mes e sem filtro que recorte a lista, senao a comparacao seria falsa.
    const wholeInvoice = Boolean(filters.account_id && filters.month && filters.year)
      && filters.view !== 'purchase'
      && !(filters.category_id || filters.sub_category_id || filters.type || filters.search || filters.status || filters.needs_review);
    const invoice = filters.view === 'invoice' || wholeInvoice
      ? await this.invoiceFigures(scope, filters, sumOf('expense', fullAmount), sumOf('income', fullAmount))
      : undefined;

    return { totalExpenses, totalIncome, balance, categoryBreakdown, needsReviewCount, ...invoice };
  }

  /**
   * Visao por fatura: total pelas transacoes e, com um cartao e um mes escolhidos, o total que o banco informou
   * para a fatura. A diferenca aparece quando o banco nao manda todas as linhas (ex.: parcelas de compras antigas);
   * o app mostra o aviso em vez de deixar o total parecer errado.
   */
  private async invoiceFigures(scope: DataScope, filters: ListFilters, expenses: number, income: number) {
    const invoiceTotal = Math.round((expenses - income) * 100) / 100;
    const { account_id: accountId, month, year } = filters;
    if (!accountId || !month || !year) return { invoiceTotal };
    const dueDate = listRangeFilter(filters);

    const bills = await prisma.creditCardBill.findMany({
      where: { accountId, dueDate, account: ownedScopeWhere(scope) as Prisma.AccountWhereInput },
      select: { totalAmount: true, dueDate: true },
    });
    if (bills.length === 0) return { invoiceTotal };
    // Em varios meses so compara com o banco se todos tiverem fatura: do contrario o total do banco
    // ficaria de fora de parte das compras e a diferenca apareceria falsa.
    const { end_year: endYear, end_month: endMonth } = filters;
    if (endYear && endMonth) {
      const monthsInPeriod = endYear * 12 + endMonth - (year * 12 + month) + 1;
      const monthsWithBill = new Set(bills.map((bill) => bill.dueDate.getUTCFullYear() * 12 + bill.dueDate.getUTCMonth())).size;
      if (monthsWithBill < monthsInPeriod) return { invoiceTotal };
    }

    const invoiceBankTotal = Math.round(bills.reduce((sum, bill) => sum + Number(bill.totalAmount), 0) * 100) / 100;
    const invoiceDifference = Math.round((invoiceBankTotal - invoiceTotal) * 100) / 100;
    // O Itau nao desconta o cashback do total: o banco tambem fecha quando bate com as compras.
    const closes = Math.abs(invoiceDifference) < 0.01 || Math.abs(invoiceBankTotal - expenses) < 0.01;
    return { invoiceTotal, invoiceBankTotal, ...(closes ? {} : { invoiceDifference }) };
  }

  /** Cota mensal de transacoes do plano: `LimitReachedResult` se o mes ja esta cheio, senao null. */
  private async monthlyQuotaReached(userId: string, transactionDate: string): Promise<LimitReachedResult | null> {
    const transactionLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (transactionLimit === undefined || transactionLimit === null) return null;

    const currentCount = await countTransactionsInMonth(userId, yearMonthOfDate(transactionDate));
    if (currentCount < transactionLimit) return null;

    return {
      limitReached: true,
      current: currentCount,
      limit: transactionLimit,
      featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
    };
  }

  async create(userId: string, body: z.infer<typeof transactionSchema>): Promise<any | LimitReachedResult> {
    const limitReached = await this.monthlyQuotaReached(userId, body.transactionDate);
    if (limitReached) return limitReached;

    await assertAccountsOwnedBy(userId, [body.accountId]);
    await assertAccountsAcceptManualEntries(userId, [body.accountId]);

    const categories = await this.categoryService.findAll(userId);
    this.assertCategoryIdsKnown(body, categories);
    const categoryFields = this.resolveCategoryFields(body, categories);
    const cycles = await loadCardCycles(userId, [body.accountId]);
    const billing = cardBilling(cycles.get(body.accountId ?? ''), { purchaseDate: body.transactionDate, billingDate: body.billingDate });

    await this.budgetAlertService.checkCreate(userId, {
      categoryId: categoryFields.categoryId,
      transactionDate: calendarDateTimeToDate(body.transactionDate),
      billingMonth: billing.billingMonth,
      amount: body.amount,
      type: body.type,
    });

    const data = await prisma.transaction.create({
      data: {
        userId,
        description: body.description,
        amount: body.amount,
        type: body.type,
        categoryId: categoryFields.categoryId,
        subCategoryId: categoryFields.subCategoryId,
        transactionDate: calendarDateTimeToDate(body.transactionDate),
        ...billing,
        status: body.status as TransactionStatus,
        accountId: body.accountId,
        merchantKey: merchantKey(body.description),
        ...(categoryFields.categoryId ? { categorySource: 'user' as const } : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
        account: { select: { id: true, name: true, type: true } },
      },
    });

    return {
      ...data,
      amount: Number(data.amount),
      offsetAmount: Number(data.offsetAmount ?? 0),
      date: data.transactionDate,
    };
  }

  /** O id do arquivo vem do cliente: de outro usuario, prenderia os lancamentos ao arquivo dele (cascade) (IMP-08). */
  private async assertImportedFilesOwnedBy(userId: string, fileIds: Array<string | null | undefined>): Promise<void> {
    const ids = [...new Set(fileIds.filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return;

    const owned = await prisma.importedFile.count({ where: { id: { in: ids }, userId } });
    if (owned !== ids.length) {
      throw Object.assign(new Error('Arquivo importado não encontrado.'), { statusCode: 400 });
    }
  }

  async bulk(
    userId: string,
    transactions: Array<z.infer<typeof import('./transaction.schema').bulkTransactionSchema>['transactions'][number]>,
    importedFileId?: string | null,
    importedFile?: z.infer<typeof bulkImportedFileSchema>,
    log: Log = NOOP_LOG,
  ): Promise<BulkResult | LimitReachedResult | ValidationErrorResult> {
    // Parcela de fatura (compra antiga) chega com a data da compra; no app ela fica no mes da fatura. A data
    // resolvida vale ja para a cota do plano, que conta pelo mes em que a linha vai ficar.
    const installments = transactions.map((transaction) =>
      resolveImportedInstallment(transaction.description, transaction.transactionDate, transaction.billingDate),
    );

    const transactionLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (transactionLimit !== undefined && transactionLimit !== null) {
      // Cada mes tem a sua cota: um extrato de varios meses so e recusado se UM deles estourar.
      const perMonth = new Map<string, { month: { year: number; month: number }; count: number }>();
      for (const [index] of transactions.entries()) {
        const month = yearMonthOfDate(installments[index].transactionDate);
        const key = `${month.year}-${month.month}`;
        const entry = perMonth.get(key) ?? { month, count: 0 };
        entry.count += 1;
        perMonth.set(key, entry);
      }

      for (const { month, count } of perMonth.values()) {
        const currentCount = await countTransactionsInMonth(userId, month);
        const remaining = transactionLimit - currentCount;

        if (remaining <= 0) {
          return {
            limitReached: true,
            current: currentCount,
            limit: transactionLimit,
            featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
          };
        }

        if (count > remaining) {
          return {
            limitReached: true,
            current: currentCount,
            limit: transactionLimit,
            featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
            remaining,
          };
        }
      }
    }

    await assertAccountsOwnedBy(userId, transactions.map((transaction) => transaction.accountId));
    await assertAccountsAcceptManualEntries(userId, transactions.map((transaction) => transaction.accountId));
    await this.assertImportedFilesOwnedBy(userId, [importedFileId, ...transactions.map((transaction) => transaction.importedFileId)]);

    const categories = await this.categoryService.findAll(userId);
    type TransactionData = Prisma.TransactionCreateManyInput;

    const validRows: TransactionData[] = [];
    const cycles = await loadCardCycles(userId, transactions.map((transaction) => transaction.accountId));
    const corrections: Array<{ description: string; type: TransactionType; categoryId: string; subCategoryId: string | null }> = [];
    let validationError: ValidationErrorResult | undefined;

    for (let index = 0; index < transactions.length; index++) {
      const transaction = transactions[index];
      const categoryFields = this.resolveCategoryFields(transaction, categories);
      if (!this.hasRequiredCategoryPair(categoryFields)) {
        validationError = {
          validationError: true,
          message: 'Categoria e subcategoria sao obrigatorias para importar transacoes.',
          index,
        };
        break;
      }

      // Escolha igual a sugestao: mantem a origem (ai/rule) e a confianca. Diferente: correcao do
      // usuario, que alem de gravar a origem `user` vira regra para o estabelecimento.
      // Sugestao sem categoria (IA fora do ar: "Outros" sem id) nao e uma sugestao real: a origem
      // e a confianca baixa ficam, a linha segue em "A revisar" e nada e aprendido.
      const hadSuggestion = Boolean(transaction.categorySource && transaction.suggestedCategoryId);
      const acceptedSuggestion = hadSuggestion
        && transaction.suggestedCategoryId === categoryFields.categoryId
        && (transaction.suggestedSubCategoryId ?? null) === categoryFields.subCategoryId;
      const emptySuggestion = Boolean(transaction.categorySource) && !transaction.suggestedCategoryId;
      const keepsSuggestion = acceptedSuggestion || emptySuggestion;

      // Sugestao da IA aceita com confianca alta tambem vira regra: na proxima importacao o
      // estabelecimento ja vem categorizado (100%) sem nova chamada de IA. Regra ja existente
      // (origem `rule`) nao e reaprendida.
      const confidentAiAcceptance = acceptedSuggestion
        && transaction.categorySource === 'ai'
        && (transaction.categoryConfidence ?? 0) >= AI_LEARN_MIN_CONFIDENCE;

      if ((hadSuggestion && !acceptedSuggestion) || confidentAiAcceptance) {
        corrections.push({
          description: transaction.description,
          type: transaction.type as TransactionType,
          categoryId: categoryFields.categoryId as string,
          subCategoryId: categoryFields.subCategoryId,
        });
      }

      validRows.push({
        userId,
        description: transaction.description,
        amount: transaction.amount,
        type: transaction.type as TransactionType,
        categoryId: categoryFields.categoryId,
        subCategoryId: categoryFields.subCategoryId,
        transactionDate: calendarDateTimeToDate(installments[index].transactionDate),
        ...cardBilling(cycles.get(transaction.accountId ?? ''), {
          purchaseDate: installments[index].transactionDate,
          billingDate: transaction.billingDate,
        }),
        ...(installments[index].purchaseDate
          ? { purchaseDate: calendarDateTimeToDate(installments[index].purchaseDate as string) }
          : {}),
        installmentNumber: installments[index].installmentNumber,
        installmentsTotal: installments[index].installmentsTotal,
        status: transaction.status as TransactionStatus,
        accountId: transaction.accountId,
        importedFileId: importedFileId || transaction.importedFileId,
        merchantKey: merchantKey(transaction.description),
        categorySource: keepsSuggestion ? transaction.categorySource : 'user',
        categoryConfidence: keepsSuggestion ? transaction.categoryConfidence ?? null : null,
      });
    }

    if (validationError) return validationError;

    if (importedFile) {
      // Arquivo e transacoes no mesmo $transaction: se as transacoes falharem, o historico nao
      // fica com um "Concluido" sem nada salvo (antes o front criava o arquivo e depois desfazia).
      const saved = await prisma.$transaction(async (tx) => {
        const file = await tx.importedFile.create({
          data: { userId, ...importedFile, totalAmount: importedFile.totalAmount ?? 0, transactionsCount: validRows.length, status: 'completed' },
        });
        const created = await tx.transaction.createManyAndReturn({
          data: validRows.map((row) => ({ ...row, importedFileId: file.id })),
          select: { id: true },
        });
        return { ids: created.map((row) => row.id), importedFileId: file.id };
      });
      await this.learnFromCorrections(userId, corrections);
      await this.runDetection(userId, log, detectionWindowDays(validRows, new Date()), saved.ids);
      return { count: saved.ids.length, importedFileId: saved.importedFileId };
    }

    const created = await prisma.transaction.createManyAndReturn({ data: validRows, select: { id: true } });
    const ids = created.map((row) => row.id);
    await this.learnFromCorrections(userId, corrections);
    await this.runDetection(userId, log, detectionWindowDays(validRows, new Date()), ids);
    return { count: ids.length };
  }

  async update(
    id: string,
    userId: string,
    body: z.infer<typeof updateTransactionSchema>,
  ): Promise<any | { notFound: true } | { transferLocked: true } | { balanceAdjustmentLocked: true } | LimitReachedResult> {
    const existing = await prisma.transaction.findFirst({
      where: { id, userId },
      include: { bill: { select: { dueDate: true } }, recurring: { select: { startDate: true, totalInstallments: true } } },
    });
    if (!existing) return { notFound: true };

    // As duas pontas da transferencia andam juntas: editar uma deixaria o saldo das contas torto.
    if (existing.transferGroupId) return { transferLocked: true };

    // O ajuste de saldo fica fora dos totais e da cota por ser o saldo informado pela pessoa, nao um
    // gasto ou receita. Tirar a exclusao (ou troca-la por 'manual') o transformaria num lancamento
    // comum que nunca passou pela cota (BIL-04).
    if (existing.exclusionReason === 'balance_adjustment' && body.excludedFromTotals !== undefined) {
      return { balanceAdjustmentLocked: true };
    }

    // Conectada e espelho do banco: so o que e opiniao do usuario pode mudar.
    const isConnected = existing.source === 'open_finance';
    const editable = isConnected
      ? {
        categoryId: body.categoryId,
        subCategoryId: body.subCategoryId,
        excludedFromTotals: body.excludedFromTotals,
        billingMonth: body.billingMonth,
      }
      : body;

    // O schema do update nao tem o teto da descricao (lancamento antigo maior que 255 seria barrado em
    // qualquer edicao); aqui vale para descricao NOVA, e a inalterada passa.
    if (
      editable.description !== undefined
      && editable.description.length > MAX_DESCRIPTION_LENGTH
      && editable.description !== String(existing.description ?? '').trim()
    ) {
      throw Object.assign(new Error('Descricao longa demais (maximo 255 caracteres).'), { statusCode: 400 });
    }

    // Mudar a data para outro mes ocupa a cota do mes de destino: confere como no create (BIL-04).
    if (editable.transactionDate && countsTowardMonthlyQuota(existing)) {
      const from = yearMonthOfDate(existing.transactionDate.toISOString());
      const to = yearMonthOfDate(editable.transactionDate);
      if (from.year !== to.year || from.month !== to.month) {
        const limitReached = await this.monthlyQuotaReached(userId, editable.transactionDate);
        if (limitReached) return limitReached;
      }
    }

    await assertAccountsOwnedBy(userId, [editable.accountId]);
    // So quando a conta MUDA: o hub reenvia a conta em toda edicao, e um lancamento antigo digitado
    // numa conta que depois foi conectada continua editavel (TX-06).
    if (editable.accountId && editable.accountId !== existing.accountId) {
      await assertAccountsAcceptManualEntries(userId, [editable.accountId]);
    }

    const shouldUpdateCategory = editable.categoryId !== undefined || editable.subCategoryId !== undefined;
    let categoryFields: ReturnType<TransactionService['resolveCategoryFields']> | undefined;
    if (shouldUpdateCategory) {
      const categories = await this.categoryService.findAll(userId);
      this.assertCategoryIdsKnown(editable, categories);
      categoryFields = this.resolveCategoryFields(editable, categories);
    }

    const billing = await this.billingOnUpdate(userId, existing, editable);

    const amount = Number(editable.amount ?? existing.amount);
    const type = editable.type ?? existing.type;
    // Trocar o tipo ou reduzir o valor abaixo do abatido desfaz o estorno (trigger): passa a contar o valor cheio.
    const keepsOffset = type === existing.type && amount >= Number(existing.offsetAmount);
    await this.budgetAlertService.checkUpdate(
      userId,
      {
        categoryId: categoryFields ? categoryFields.categoryId : existing.categoryId,
        transactionDate: editable.transactionDate ? mergeCalendarDateTime(editable.transactionDate, existing.transactionDate) : existing.transactionDate,
        billingMonth: billing?.billingMonth !== undefined ? billing.billingMonth : existing.billingMonth ?? null,
        amount: netAmount({ amount, offsetAmount: keepsOffset ? existing.offsetAmount : 0 }),
        type,
      },
      existing.id,
    );

    // Desfazer uma exclusao (da deteccao ou do banco) trava a transacao e o par contra nova deteccao.
    // Vem ANTES da gravacao: se falhar, a edicao nao acontece e nada fica destravado.
    if (editable.excludedFromTotals === false && existing.excludedFromTotals) {
      await transferDetectionService.unflagPair(userId, id);
    }

    const data = await prisma.transaction.update({
      where: { id },
      data: {
        description: editable.description,
        amount: editable.amount,
        type: editable.type,
        categoryId: categoryFields?.categoryId,
        subCategoryId: categoryFields?.subCategoryId,
        transactionDate: editable.transactionDate ? mergeCalendarDateTime(editable.transactionDate, existing.transactionDate) : undefined,
        ...billing,
        status: editable.status as TransactionStatus,
        accountId: editable.accountId,
        excludedFromTotals: editable.excludedFromTotals,
        // true e decisao do usuario ('manual'); false apaga o motivo anterior (o unflagPair acima trava a deteccao).
        ...(editable.excludedFromTotals === undefined
          ? {}
          : { exclusionReason: editable.excludedFromTotals ? ('manual' as const) : null }),
        categoryLockedAt: isConnected && categoryFields ? new Date() : undefined,
        merchantKey: editable.description !== undefined ? merchantKey(editable.description) : undefined,
        ...(categoryFields?.categoryId ? { categorySource: 'user' as const, categoryConfidence: null } : {}),
      },
      include: {
        category: { select: { id: true, name: true } },
        subCategory: { select: { id: true, name: true } },
        account: { select: { id: true, name: true, type: true } },
      },
    });

    const similarCount = categoryFields?.categoryId
      ? await this.learnAndCountSimilar(userId, data, categoryFields.categoryId, categoryFields.subCategoryId)
      : 0;

    return {
      ...data,
      amount: Number(data.amount),
      offsetAmount: Number(data.offsetAmount ?? 0),
      date: data.transactionDate,
      similarCount,
    };
  }

  /**
   * O que a edição grava de vencimento e mês da fatura, ou undefined se nada muda. O mês escolhido pela pessoa
   * (`billingMonthLockedAt`) só sai por ela: pedindo o automático (`null`) ou trocando a conta.
   */
  private async billingOnUpdate(
    userId: string,
    existing: ExistingForBilling,
    editable: Partial<z.infer<typeof updateTransactionSchema>>,
  ): Promise<Partial<CardBilling & { billingMonthLockedAt: Date | null }> | undefined> {
    const existingDate = () => existing.transactionDate.toISOString().slice(0, 10);
    const accountId = editable.accountId !== undefined ? editable.accountId : existing.accountId;
    // So quando MUDAM de fato: o hub reenvia data e conta em toda edicao, e recalcular entao tirava da fatura a
    // linha importada (TX-05).
    const accountChanged = accountId !== existing.accountId;
    const dateChanged = editable.transactionDate !== undefined && editable.transactionDate.slice(0, 10) !== existingDate();
    const billingChanged = editable.billingDate !== undefined
      && editable.billingDate.slice(0, 10) !== existing.billingDate?.toISOString().slice(0, 10);
    // Conta conectada e espelho do banco: data, conta e vencimento nem chegam aqui.
    const moved = accountChanged || dateChanged || billingChanged;

    let computed: CardBilling | undefined;
    if (moved) {
      const cycles = await loadCardCycles(userId, [accountId]);
      computed = cardBilling(cycles.get(accountId ?? ''), {
        purchaseDate: editable.transactionDate ?? existingDate(),
        // Vencimento reenviado sem mudanca e o antigo: nao segura a compra na fatura de antes.
        billingDate: billingChanged ? editable.billingDate : undefined,
        // A fatura do banco era do cartao anterior.
        billDueDate: accountChanged ? undefined : existing.bill?.dueDate.toISOString().slice(0, 10),
      });
    }

    if (typeof editable.billingMonth === 'string') {
      const account = accountId
        ? await prisma.account.findFirst({ where: { id: accountId, userId }, select: { type: true } })
        : null;
      if (account?.type !== 'credit_card') {
        throw Object.assign(new Error('O mês da fatura só pode ser ajustado em cartão de crédito.'), { statusCode: 400 });
      }
      return {
        ...(computed ? { billingDate: computed.billingDate } : {}),
        billingMonth: calendarDateTimeToDate(`${editable.billingMonth}-01`),
        billingMonthLockedAt: new Date(),
      };
    }

    if (editable.billingMonth === null) {
      const cycle = (await loadCardCycles(userId, [accountId])).get(accountId ?? '') ?? null;
      const automatic = automaticBilling({
        ...existing,
        transactionDate: calendarDateTimeToDate(editable.transactionDate?.slice(0, 10) ?? existingDate()),
        billingDate: computed?.billingDate ?? existing.billingDate,
        billDueDate: accountChanged ? null : existing.bill?.dueDate ?? null,
        installmentStartDate: existing.recurring?.totalInstallments ? existing.recurring.startDate : null,
      }, cycle);
      return { ...automatic, billingMonthLockedAt: null };
    }

    if (!computed) return undefined;
    if (!existing.billingMonthLockedAt) return computed;
    // O ajuste era da fatura do cartao anterior; na mesma conta ele continua valendo.
    return accountChanged ? { ...computed, billingMonthLockedAt: null } : { billingDate: computed.billingDate };
  }

  /**
   * A categoria escolhida vira regra do estabelecimento (so Pro/Familia) e devolve quantas outras
   * transacoes do mesmo estabelecimento ainda estao com outra categoria. Nunca falha a edicao.
   */
  private async learnAndCountSimilar(
    userId: string,
    transaction: { id: string; description: string; type: TransactionType; merchantKey: string | null },
    categoryId: string,
    subCategoryId: string | null,
  ): Promise<number> {
    try {
      const learned = await transactionCategorizer.learn(userId, {
        description: transaction.description,
        type: transaction.type,
        categoryId,
        subCategoryId,
      });
      if (!learned) return 0;

      return await categorizationRuleService.countSimilar(
        userId, learned.merchantKey, transaction.type, transaction.id, { categoryId, subCategoryId },
      );
    } catch (error) {
      console.warn('[Transactions] aprendizado de categoria falhou:', error instanceof Error ? error.message : error);
      return 0;
    }
  }

  private async learnFromCorrections(
    userId: string,
    corrections: Array<{ description: string; type: TransactionType; categoryId: string; subCategoryId: string | null }>,
  ): Promise<void> {
    // Mesma chave e tipo no lote: vale a ultima escolha.
    const latest = new Map(corrections.map((item) => [`${item.type}|${merchantKey(item.description)}`, item]));

    try {
      await transactionCategorizer.learnMany(userId, [...latest.values()]);
    } catch (error) {
      console.warn('[Transactions] aprendizado de categoria falhou:', error instanceof Error ? error.message : error);
    }
  }

  /** Aplica a categoria da transacao `id` as outras do mesmo estabelecimento (exceto as definidas pelo usuario). */
  async applyCategoryToSimilar(id: string, userId: string): Promise<{ updated: number } | { notFound: true } | { noCategory: true }> {
    const existing = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true };
    if (!existing.categoryId || !existing.merchantKey) return { noCategory: true };

    const updated = await categorizationRuleService.applyToSimilar(
      userId,
      existing.merchantKey,
      existing.type,
      existing.id,
      { categoryId: existing.categoryId, subCategoryId: existing.subCategoryId },
    );
    return { updated };
  }

  async delete(id: string, userId: string): Promise<{ ok: true } | { notFound: true } | { readOnly: true } | { conflict: true }> {
    const existing = await prisma.transaction.findFirst({ where: { id, userId } });
    if (!existing) return { notFound: true };
    if (existing.source === 'open_finance') return { readOnly: true };

    // Movimento gerado por um aporte em meta: excluir por qualquer lado desfaz o aporte inteiro
    // (as duas pontas e a contribuicao). Senao o progresso da meta seguiria contando dinheiro que
    // ja nao se moveu, ou o saldo ficaria com um movimento que a meta nao conta.
    if (existing.goalContributionId) {
      const contribution = await prisma.goalContribution.findFirst({
        where: { id: existing.goalContributionId, userId },
        select: { goalId: true, amount: true },
      });
      await prisma.$transaction([
        prisma.transaction.deleteMany({ where: { userId, goalContributionId: existing.goalContributionId } }),
        prisma.goalContribution.deleteMany({ where: { id: existing.goalContributionId, userId } }),
      ]);
      // A meta concluida por esse aporte volta a ativa (PLAN-01).
      if (contribution) await goalService.reopenIfBelowTarget(userId, contribution.goalId, Number(contribution.amount));
      return { ok: true };
    }

    // Ponta de um aporte ou resgate de investimento: excluir desfaz o movimento (a posicao volta ao que era).
    // Se desfazer deixaria a posicao negativa, nada e apagado; movimento que ja nao existe cai na regra abaixo.
    if (existing.investmentMovementId) {
      const result = await investmentMovementService.deleteMovement(userId, existing.investmentMovementId);
      if ('ok' in result) return { ok: true };
      if ('conflict' in result) return { conflict: true };
    }

    // Excluir uma ponta da transferencia exclui a outra: nunca fica um lado so.
    if (existing.transferGroupId) {
      await prisma.transaction.deleteMany({ where: { userId, transferGroupId: existing.transferGroupId } });
      return { ok: true };
    }

    // Par detectado automaticamente: a decisao do usuario vence. A parceira volta a contar e as duas
    // ficam travadas contra nova deteccao (e a sugestao dismissed e gravada).
    if (existing.pairedTransactionId) {
      await transferDetectionService.unflagPair(userId, id);
    }

    // Uma linha marcada pela deteccao pode apontar para esta sem que esta aponte de volta (o banco, ou a pessoa, ja a
    // tinha tirado dos totais): sem soltar, ela ficaria escondida para sempre.
    await transferDetectionService.releasePartners(userId, [id]);
    await prisma.transaction.delete({ where: { id } });
    return { ok: true };
  }

  async processUpload(
    userId: string,
    buffer: Buffer,
    mimetype: string,
    filename: string,
    log: Log = NOOP_LOG,
  ): Promise<{ uploaded: UploadResult[] }> {
    let extractedTransactions: AiTransaction[] = [];

    try {
      const parsed = await this.parserService.parse(buffer, mimetype, filename);
      // O parser ja sabe se e despesa ou receita; sem o `type`, o ai-service
      // deduz income de todo valor positivo (bug 5).
      extractedTransactions = parsed.map((transaction) => ({
        description: transaction.rawDescription,
        amount: transaction.rawAmount,
        date: transaction.date,
        type: transaction.type,
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via parser');
    } catch (error) {
      log.warn({ error: error instanceof Error ? error.message : String(error) }, 'Parser deterministico falhou, tentando via IA...');
    }

    if (extractedTransactions.length === 0) {
      const text = await FileParser.extractTextFromBuffer(buffer, filename);
      // O prompt de extracao do ai-service devolve gastos negativos e ganhos
      // positivos, em reais: o sinal vira o `type` e o valor segue em modulo.
      const aiExtracted = await aiServiceClient.extractTransactions(userId, text);
      extractedTransactions = aiExtracted.map((transaction): AiTransaction => ({
        description: transaction.description,
        amount: Math.round(Math.abs(transaction.amount) * 100),
        date: transaction.date,
        type: transaction.amount < 0 ? 'expense' : 'income',
      }));
      log.debug({ count: extractedTransactions.length }, 'Transactions extracted via AI');
    }

    const categories = await this.categoryService.findAll(userId);
    const outputs = await transactionCategorizer.categorize(
      userId,
      extractedTransactions.map((transaction) => ({
        description: transaction.description,
        amount: transaction.amount,
        type: (transaction.type ?? 'expense') as TransactionType,
        date: transaction.date,
      })),
      await this.categoryService.findAllForCategorization(userId),
    );
    const categorized = extractedTransactions.map((transaction, index) => ({
      ...transaction,
      type: transaction.type ?? 'expense',
      ...outputs[index],
    }));

    const importedFile = await prisma.importedFile.create({
      data: {
        userId,
        fileName: filename,
        fileType: mimetype,
        status: 'processing',
        transactionsCount: 0,
        totalAmount: categorized.reduce((sum, transaction) => sum + Math.abs(transaction.amount) / 100, 0),
      },
    });

    const results: UploadResult[] = [];

    for (const transaction of categorized) {
      try {
        const transactionDate = calendarDateTimeToDate(transaction.date || new Date().toISOString().split('T')[0]);
        const categoryFields = this.resolveCategoryFields(
          {
            categoryId: transaction.categoryId,
            subCategoryId: transaction.subCategoryId,
            category: transaction.categoryName,
            subCategory: transaction.subCategoryName,
          },
          categories,
        );

        if (!this.hasRequiredCategoryPair(categoryFields)) {
          throw new Error('Categoria e subcategoria sao obrigatorias na importacao.');
        }

        const created = await prisma.transaction.create({
          data: {
            userId,
            amount: Math.abs(transaction.amount) / 100,
            type: transaction.type as TransactionType,
            transactionDate,
            billingDate: calendarDateTimeToDate(transactionDate.toISOString().slice(0, 10)),
            description: transaction.description,
            status: 'confirmed',
            categoryId: categoryFields.categoryId,
            subCategoryId: categoryFields.subCategoryId,
            importedFileId: importedFile.id,
            merchantKey: merchantKey(transaction.description),
            categorySource: transaction.source,
            categoryConfidence: transaction.source ? transaction.confidence : null,
          },
        });

        results.push({
          transactionId: created.id,
          description: transaction.description,
          suggestedCategory: transaction.categoryName,
          suggestedSubCategory: transaction.subCategoryName,
          confidence: transaction.confidence,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        log.error({ error: message, description: transaction.description }, 'Error inserting transaction');
      }
    }

    const finalStatus = results.length === categorized.length
      ? 'completed'
      : results.length > 0
        ? 'partial'
        : 'failed';

    await prisma.importedFile.update({
      where: { id: importedFile.id },
      data: {
        status: finalStatus,
        transactionsCount: results.length,
      },
    });

    await this.runDetection(userId, log);

    return { uploaded: results };
  }

  /**
   * Melhor esforco: nada aqui faz a importacao falhar. Estorno primeiro (uma devolucao de Pix nao pode virar
   * transferencia entre contas proprias) e o alerta de orcamento por ultimo, ja com o valor liquido.
   */
  private async runDetection(
    userId: string,
    log: Log,
    sinceDays: number = AUTO_DETECTION_WINDOW_DAYS,
    transactionIds?: string[],
  ): Promise<void> {
    const options = { sinceDays, apply: true, ...(transactionIds ? { transactionIds } : {}) };
    try {
      await refundService.detectForUser(userId, options);
    } catch {
      log.warn({ userId }, 'Vinculo de estornos falhou apos a importacao');
    }
    try {
      await transferDetectionService.detectForUser(userId, options);
    } catch {
      log.warn({ userId }, 'Deteccao de transferencias falhou apos a importacao');
    }
    if (!transactionIds) return;
    try {
      await this.budgetAlertService.checkInserted(userId, transactionIds);
    } catch {
      log.warn({ userId }, 'Alerta de orcamento falhou apos a importacao');
    }
  }
}

export const transactionService = new TransactionService();
