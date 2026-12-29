import { keepPreviousData, useQuery, useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { isDefaultSort, type TransactionSort } from "@/lib/transaction-filters";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";

export interface Transaction {
  id: string;
  /** Dono da transação; na visão familiar pode ser outro membro (somente leitura). */
  userId?: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId?: string;
  subCategoryId?: string;
  category: string;
  subCategory?: string | null;
  transactionDate: string;
  /** Carimbo ISO de quando o lançamento foi criado; a API guarda só o dia em `transactionDate`. */
  createdAt?: string;
  /** Data da fatura do cartão (AAAA-MM-DD); quem não informa deixa o servidor calcular. */
  billingDate?: string;
  /** Mês em que a fatura do cartão vence (AAAA-MM-01); `null`: vale a data da compra. */
  billingMonth?: string | null;
  /** Preenchido quando o mês da fatura foi escolhido pela pessoa. */
  billingMonthLockedAt?: string | null;
  /** Vencimento dessa fatura (AAAA-MM-DD). */
  invoiceDueDate?: string | null;
  /** Dia da compra original, quando difere de `transactionDate` (parcela cobrada depois). */
  purchaseDate?: string | null;
  status: 'pending' | 'confirmed' | 'cancelled' | 'review';
  accountId?: string | null;
  /** Nome da conta vinculada (derivado da relação com Account; somente leitura). */
  account?: string;
  /** Tipo da conta (checking, savings...), para diferenciar contas de mesmo nome. */
  accountType?: string;
  /** `open_finance`: espelho do banco; só categoria e totais são editáveis. */
  source?: 'manual' | 'open_finance' | 'statement';
  /** Movimento entre contas próprias, fora de orçamentos e análises. */
  excludedFromTotals?: boolean;
  /** Por que a transação está fora dos totais; `null` quando conta normalmente. */
  exclusionReason?: ExclusionReason | null;
  /** Preenchido nas duas pontas de uma transferência (mesmo id): excluir uma exclui a outra. */
  transferGroupId?: string | null;
  /** Aporte em meta que gerou esta transação (movimento de conta, fora dos totais). */
  goalContributionId?: string | null;
  /** Parcela (ex.: 3 de 10): vem de um parcelamento, de um lançamento parcelado ou do banco. */
  installmentNumber?: number | null;
  installmentsTotal?: number | null;
  /** Quem definiu a categoria: você, uma regra aprendida, o banco ou a IA. */
  categorySource?: CategorySource | null;
  /** Confiança (0–1) da sugestão da IA; ausente quando não foi a IA. */
  categoryConfidence?: number | null;
  /** Quanto foi anulado por estorno ou devolução; nos totais conta `amount - offsetAmount`. */
  offsetAmount?: number;
  /** De que lado do estorno está; vem também em item de outra pessoa da família. */
  refundRole?: 'refund' | 'original' | null;
  /** Lançamentos que este estorno desfaz. Vazio em item de outra pessoa da família. */
  refundOf?: RefundLink[];
  /** Estornos ou devoluções que desfizeram este lançamento. */
  refundedBy?: RefundLink[];
}

export interface RefundLink {
  /** O lançamento do outro lado. */
  id: string;
  description: string;
  date: string;
  /** Quanto dele foi abatido por este vínculo. */
  amount: number;
}

export type ExclusionReason = 'bill_payment' | 'own_transfer' | 'investment' | 'goal_contribution' | 'manual' | 'balance_adjustment';

export const EXCLUSION_REASON_LABEL: Record<ExclusionReason, string> = {
  bill_payment: 'Pagamento de fatura',
  own_transfer: 'Transferência entre suas contas',
  investment: 'Aplicação',
  goal_contribution: 'Aporte em meta',
  manual: 'Marcada por você',
  balance_adjustment: 'Ajuste de saldo',
};

export type CategorySource = 'user' | 'rule' | 'provider' | 'ai';

/** Abaixo disso a sugestão da IA entra em "A revisar" (mesmo limiar do backend). */
export const REVIEW_CONFIDENCE_THRESHOLD = 0.7;

export function needsReview(tx: Pick<Transaction, 'categorySource' | 'categoryConfidence'>): boolean {
  return tx.categorySource === 'ai' && (tx.categoryConfidence ?? 0) < REVIEW_CONFIDENCE_THRESHOLD;
}

export interface BulkTransactionInput {
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId: string;
  subCategoryId: string;
  transactionDate: string;
  billingDate?: string;
  status: 'pending' | 'confirmed' | 'review';
  accountId?: string;
  /** Eco da sugestão recebida na importação: se a escolha final for igual, mantém a origem; se não, vira regra. */
  suggestedCategoryId?: string | null;
  suggestedSubCategoryId?: string | null;
  categorySource?: 'ai' | 'rule' | 'provider';
  categoryConfidence?: number;
}

type RawCategoryField = string | { id: string; name: string; [key: string]: unknown };
type RawAccountField = { id: string; name: string; type: string } | null;

interface RawTransaction extends Omit<Transaction, 'category' | 'subCategory' | 'account' | 'categoryConfidence'> {
  categoryConfidence?: number | string | null;
  category: RawCategoryField;
  subCategory?: RawCategoryField;
  account?: RawAccountField;
}

function normalizeCategoryName(cat: RawCategoryField | undefined): string | undefined {
  if (cat == null) return undefined;
  return typeof cat === 'string' ? cat : (cat?.name ?? '');
}

function normalizeTransaction(raw: RawTransaction): Transaction {
  const category = normalizeCategoryName(raw.category);
  const subCategory = normalizeCategoryName(raw.subCategory);

  // Categoria e subcategoria ja normalizadas para o nome; o TS nao estreita o spread condicional.
  return {
    ...raw,
    ...(category !== undefined && { category }),
    ...(subCategory !== undefined && { subCategory }),
    account: raw.account?.name,
    accountType: raw.account?.type,
    // Decimal do Prisma chega como string.
    ...(raw.categoryConfidence != null && { categoryConfidence: Number(raw.categoryConfidence) }),
  } as Transaction;
}

/**
 * Como o mês é contado: `reference` (padrão da API) = mês em que a fatura do cartão vence, ou o da
 * compra quando não há fatura; `purchase` = data da compra/parcela; `invoice` = vencimento da fatura.
 */
export type TransactionMonthView = 'reference' | 'purchase' | 'invoice';

/** Período da consulta: mês e ano ('all' = sem filtro) e, num período de vários meses, o mês e o ano do fim. */
function appendPeriod(params: URLSearchParams, month: string, year: string, endMonth?: string, endYear?: string) {
  if (month && month !== 'all') params.append('month', month);
  if (year && year !== 'all') params.append('year', year);
  if (endMonth && endYear) {
    params.append('end_month', endMonth);
    params.append('end_year', endYear);
  }
}

/** Só vai para a API a ordenação que foge do padrão (data, da mais recente), que é a que ela já usa. */
function appendSort(params: URLSearchParams, sort?: TransactionSort) {
  if (!sort || isDefaultSort(sort)) return;
  params.append('sort', sort.field);
  params.append('order', sort.direction);
}

export function useTransactions(
  month: string,
  year: string,
  page: number = 1,
  limit: number = 20,
  category?: string,
  type?: string,
  search?: string,
  subCategory?: string,
  accountId?: string,
  onlyNeedsReview: boolean = false,
  view: TransactionMonthView = 'reference',
  /** Fim de um período de vários meses (o início é `month`/`year`). */
  endMonth?: string,
  endYear?: string,
  /** Ordenação da tabela; sem ela (ou na padrão, data da mais recente) a API usa a ordem de sempre. */
  sort?: TransactionSort,
  /** Incluir as transacoes marcadas (padrao: true); false = so as que contam. */
  includeExcluded: boolean = true,
) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transactions", user?.id, scope, month, year, endMonth, endYear, page, limit, category, type, search, subCategory, accountId, onlyNeedsReview, view, sort?.field, sort?.direction, includeExcluded],
    queryFn: async () => {
      const params = new URLSearchParams();
      appendPeriod(params, month, year, endMonth, endYear);
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (category && category !== 'all') params.append('category_id', category);
      if (type && type !== 'all') params.append('type', type);
      if (search) params.append('search', search);
      if (subCategory && subCategory !== 'all') params.append('sub_category_id', subCategory);
      if (accountId && accountId !== 'all') params.append('account_id', accountId);
      if (onlyNeedsReview) params.append('needs_review', 'true');
      if (!includeExcluded) params.append('include_excluded', 'false');
      if (view !== 'reference') params.append('view', view);
      appendSort(params, sort);

      const response = await api.get<{ data: RawTransaction[], meta: { page: number, limit: number, total: number } }>(withScope(`/transactions?${params.toString()}`, scope));
      return { ...response, data: response.data.map(normalizeTransaction) };
    },
    enabled: !!user,
    // Ao mudar filtro ou página, mantém a lista anterior na tela até a nova chegar, em vez de
    // trocar tudo por skeleton a cada tecla.
    placeholderData: keepPreviousData,
  });
}

export interface TransactionExportFilters {
  month: string;
  year: string;
  endMonth?: string;
  endYear?: string;
  category?: string;
  type?: string;
  search?: string;
  subCategory?: string;
  accountId?: string;
  onlyNeedsReview?: boolean;
  includeExcluded?: boolean;
  view?: TransactionMonthView;
  sort?: TransactionSort;
}

/**
 * Baixa as transações em CSV com os mesmos filtros da lista (sem paginação). Não é uma query:
 * é uma ação do usuário que devolve um arquivo e não deixa nada em cache.
 */
export function useExportTransactions() {
  const { scope } = useDataScope();

  return useMutation({
    mutationFn: async (filters: TransactionExportFilters) => {
      const params = new URLSearchParams();
      appendPeriod(params, filters.month, filters.year, filters.endMonth, filters.endYear);
      if (filters.category && filters.category !== 'all') params.append('category_id', filters.category);
      if (filters.type && filters.type !== 'all') params.append('type', filters.type);
      if (filters.search) params.append('search', filters.search);
      if (filters.subCategory && filters.subCategory !== 'all') params.append('sub_category_id', filters.subCategory);
      if (filters.accountId && filters.accountId !== 'all') params.append('account_id', filters.accountId);
      if (filters.onlyNeedsReview) params.append('needs_review', 'true');
      if (filters.includeExcluded === false) params.append('include_excluded', 'false');
      if (filters.view && filters.view !== 'reference') params.append('view', filters.view);
      appendSort(params, filters.sort);

      const file = await api.download(withScope(`/transactions/export?${params.toString()}`, scope));
      return { ...file, filename: file.filename ?? 'finwise-transacoes.csv' };
    },
  });
}

export interface CategoryBreakdownItem {
  name: string;
  total: number;
  income?: number;
  expense?: number;
}

export function useTransactionsSummary(
  month: string,
  year: string,
  category?: string,
  type?: string,
  search?: string,
  subCategory?: string,
  accountId?: string,
  view: TransactionMonthView = 'reference',
  endMonth?: string,
  endYear?: string,
  /** Fila "A revisar" ligada: o saldo, os totais e o gráfico passam a somar só o que a lista mostra. */
  onlyNeedsReview: boolean = false,
  /** Incluir as transacoes marcadas (padrao: true); false = so as que contam. */
  includeExcluded: boolean = true,
) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transactions-summary", user?.id, scope, month, year, endMonth, endYear, category, type, search, subCategory, accountId, view, onlyNeedsReview, includeExcluded],
    queryFn: async () => {
      const params = new URLSearchParams();
      appendPeriod(params, month, year, endMonth, endYear);
      if (category && category !== 'all') params.append('category_id', category);
      if (type && type !== 'all') params.append('type', type);
      if (search) params.append('search', search);
      if (subCategory && subCategory !== 'all') params.append('sub_category_id', subCategory);
      if (accountId && accountId !== 'all') params.append('account_id', accountId);
      if (onlyNeedsReview) params.append('needs_review', 'true');
      if (!includeExcluded) params.append('include_excluded', 'false');
      if (view !== 'reference') params.append('view', view);

      const response = await api.get<{
        totalExpenses: number,
        totalIncome: number,
        balance: number,
        categoryBreakdown: CategoryBreakdownItem[],
        /** Sugestões da IA ainda não confirmadas (só as suas). */
        needsReviewCount?: number,
        /** Só na visão por fatura: despesas menos créditos, o valor da fatura do cartão. */
        invoiceTotal?: number,
        /** Com um cartão e um mês: o total que o banco informou para a fatura. */
        invoiceBankTotal?: number,
        /** Total do banco menos o das transações, só quando não fecham (o banco não mandou todas as linhas). */
        invoiceDifference?: number
      }>(withScope(`/transactions/summary?${params.toString()}`, scope));
      return response;
    },
    enabled: !!user,
    placeholderData: keepPreviousData,
  });
}

export function useAnalyticsTransactions() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transactions", user?.id, scope],
    queryFn: async () => {
      const response = await api.get<{ data: RawTransaction[] }>(withScope("/transactions/analytics", scope));
      return response.data.map(normalizeTransaction);
    },
    enabled: !!user,
  });
}

/**
 * Análise e orçamentos leem os mesmos lançamentos da lista. Toda mutação que cria, muda ou apaga um
 * lançamento chama isto; sem ele a tela aberta mostra o número antigo até a pessoa sair e voltar.
 */
function invalidateAnalysisViews(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
  queryClient.invalidateQueries({ queryKey: ["financial-rule"] });
  queryClient.invalidateQueries({ queryKey: ["budget-variance"] });
  queryClient.invalidateQueries({ queryKey: ["budget-spending"] });
  queryClient.invalidateQueries({ queryKey: ["budgets"] });
}

/** O lançamento muda o saldo da conta: o card do Dashboard e a tela de contas leem `accounts*` (TX-07). */
function invalidateAccountBalances(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ["accounts"] });
  queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
}

/** Excluir a ponta de um aporte desfaz o aporte: o progresso da meta muda. */
function invalidateGoals(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: ["goals"] });
  queryClient.invalidateQueries({ queryKey: ["goal"] });
  queryClient.invalidateQueries({ queryKey: ["goals-summary"] });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tx: Omit<Transaction, 'id'>) => {
      return api.post("/transactions", tx);
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["plan-usage"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      invalidateAccountBalances(queryClient);
    },
  });
}

export interface TransferInput {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  /** YYYY-MM-DD */
  date: string;
  description?: string;
}

/** Move dinheiro entre duas contas próprias: o saldo muda, gastos e receitas não. */
export function useCreateTransfer() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: TransferInput) => api.post("/transactions/transfers", input),
    onSuccess: () => {
      // Transferir para conta de investimento conta no "Futuro" da Análise.
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // O saldo das duas contas mudou.
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Omit<Transaction, 'subCategory'>> & { id: string; subCategory?: string | null }) => {
      // `similarCount`: outras transações do mesmo estabelecimento ainda com outra categoria.
      return api.put<{ similarCount?: number }>(`/transactions/${id}`, updates);
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // Voltar para os totais recusa a sugestao da transacao (e da parceira) no backend.
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
      // Mudar o mês da fatura muda as parcelas a vencer.
      queryClient.invalidateQueries({ queryKey: ["open-finance", "commitments"] });
      // Valor, tipo ou conta editados mudam o saldo das contas.
      invalidateAccountBalances(queryClient);
    },
  });
}

export function useApplyCategoryToSimilar() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.post<{ updated: number }>(`/transactions/${id}/apply-category-to-similar`, {});
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/transactions/${id}`);
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      // A ponta de um aporte/resgate de investimento desfaz o movimento da posição (valor e histórico).
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
      queryClient.invalidateQueries({ queryKey: ["investment-movements"] });
      // Sugestao com a transacao apagada fica velha e some da lista.
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["plan-usage"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      invalidateAccountBalances(queryClient);
      invalidateGoals(queryClient);
    },
  });
}

/** Registro do arquivo no histórico de importações: o servidor cria junto com as transações (tudo ou nada). */
export interface BulkImportedFile {
  fileName: string;
  fileType?: string;
  bank?: string;
  totalAmount?: number;
  referenceMonth?: number;
  referenceYear?: number;
}

export function useBulkCreateTransactions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ transactions, importedFileId, importedFile }: { transactions: BulkTransactionInput[]; importedFileId?: string; importedFile?: BulkImportedFile }) => {
      return api.post<{ count: number; importedFileId?: string }>("/transactions/bulk", { transactions, importedFileId, importedFile });
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["imported-files"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["plan-usage"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // O servidor roda a detecção de transferências depois de gravar: pode marcar pares ou criar sugestões.
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
      // Lançamentos numa conta mudam o saldo dela.
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export type BatchTransactionsInput =
  | { action: 'delete'; ids: string[] }
  | { action: 'categorize'; ids: string[]; categoryId: string; subCategoryId: string };

export type BatchSkipReason = 'notFound' | 'readOnly' | 'conflict' | 'transferLocked';

export interface BatchTransactionsResult {
  done: number;
  /** O que não pôde ser feito, com o motivo: o resto do lote segue. */
  skipped: Array<{ id: string; reason: BatchSkipReason }>;
}

/** Exclui ou recategoriza várias transações de uma vez (até 100). */
export function useBatchTransactions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: BatchTransactionsInput) => api.post<BatchTransactionsResult>("/transactions/batch", input),
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["plan-usage"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      // Excluir pode desfazer transferência, aporte em meta ou movimento de investimento.
      queryClient.invalidateQueries({ queryKey: ["accounts"] });
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
      queryClient.invalidateQueries({ queryKey: ["investment-movements"] });
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
      invalidateGoals(queryClient);
    },
  });
}

export function useDeleteImportedFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/imported-files/${id}`);
    },
    onSuccess: () => {
      invalidateAnalysisViews(queryClient);
      queryClient.invalidateQueries({ queryKey: ["imported-files"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      invalidateAccountBalances(queryClient);
      toast.success("Importação excluída com sucesso.");
    },
    onError: () => {
      toast.error("Erro ao excluir importação", {
        description: "Não foi possível excluir. Tente novamente.",
      });
    },
  });
}

/** Linha do histórico de importações (`GET /imported-files`), com os campos que a tela usa. */
export interface ImportedFileRow {
  id: string;
  fileName: string;
  bank?: string | null;
  totalAmount: number;
  transactionsCount: number;
  referenceMonth?: number | null;
  referenceYear?: number | null;
  createdAt: string;
}

export function useImportedFiles() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["imported-files", user?.id],
    queryFn: async () => {
      return api.get<ImportedFileRow[]>("/imported-files");
    },
    enabled: !!user,
  });
}

