import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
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
  subCategory?: string;
  transactionDate: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'review';
  accountId?: string | null;
  /** Nome da conta vinculada (derivado da relação com Account; somente leitura). */
  account?: string;
  /** `open_finance`: espelho do banco; só categoria e totais são editáveis. */
  source?: 'manual' | 'open_finance';
  /** Movimento entre contas próprias, fora de orçamentos e análises. */
  excludedFromTotals?: boolean;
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
}

type RawCategoryField = string | { id: string; name: string; [key: string]: unknown };
type RawAccountField = { id: string; name: string; type: string } | null;

interface RawTransaction extends Omit<Transaction, 'category' | 'subCategory' | 'account'> {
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

  return {
    ...raw,
    ...(category !== undefined && { category }),
    ...(subCategory !== undefined && { subCategory }),
    account: raw.account?.name,
  };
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
) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transactions", user?.id, scope, month, year, page, limit, category, type, search, subCategory, accountId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month && month !== 'all') params.append('month', month);
      if (year && year !== 'all') params.append('year', year);
      params.append('page', String(page));
      params.append('limit', String(limit));
      if (category && category !== 'all') params.append('category_id', category);
      if (type && type !== 'all') params.append('type', type);
      if (search) params.append('search', search);
      if (subCategory && subCategory !== 'all') params.append('sub_category', subCategory);
      if (accountId && accountId !== 'all') params.append('account_id', accountId);

      const response = await api.get<{ data: RawTransaction[], meta: { page: number, limit: number, total: number } }>(withScope(`/transactions?${params.toString()}`, scope));
      return { ...response, data: response.data.map(normalizeTransaction) };
    },
    enabled: !!user,
  });
}

export function useTransactionsSummary(
  month: string,
  year: string,
  category?: string,
  type?: string,
  search?: string,
  subCategory?: string,
  accountId?: string,
) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transactions-summary", user?.id, scope, month, year, category, type, search, subCategory, accountId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month && month !== 'all') params.append('month', month);
      if (year && year !== 'all') params.append('year', year);
      if (category && category !== 'all') params.append('category_id', category);
      if (type && type !== 'all') params.append('type', type);
      if (search) params.append('search', search);
      if (subCategory && subCategory !== 'all') params.append('sub_category', subCategory);
      if (accountId && accountId !== 'all') params.append('account_id', accountId);

      const response = await api.get<{
        totalExpenses: number,
        totalIncome: number,
        balance: number,
        categoryBreakdown: { name: string, total: number }[]
      }>(withScope(`/transactions/summary?${params.toString()}`, scope));
      return response;
    },
    enabled: !!user,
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

export function useCreateTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tx: Omit<Transaction, 'id'>) => {
      return api.post("/transactions", tx);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useUpdateTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Transaction> & { id: string }) => {
      return api.put(`/transactions/${id}`, updates);
    },
    onSuccess: () => {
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
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useBulkCreateTransactions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ transactions, importedFileId }: { transactions: BulkTransactionInput[]; importedFileId?: string }) => {
      return api.post("/transactions/bulk", { transactions, importedFileId });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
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
      queryClient.invalidateQueries({ queryKey: ["imported-files"] });
      queryClient.invalidateQueries({ queryKey: ["transactions"] });
      queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      toast.success("Importação excluída com sucesso.");
    },
    onError: () => {
      toast.error("Erro ao excluir importação", {
        description: "Não foi possível excluir. Tente novamente.",
      });
    },
  });
}

export function useImportedFiles() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["imported-files", user?.id],
    queryFn: async () => {
      return api.get<unknown[]>("/imported-files");
    },
    enabled: !!user,
  });
}

export interface ImportedFileInput {
  fileName: string;
  fileType?: string;
  status: string;
  transactionsCount: number;
  bank?: string;
  totalAmount: number;
  referenceMonth: number;
  referenceYear: number;
}

export function useCreateImportedFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (fileData: ImportedFileInput) => {
      return api.post<{ id: string }>("/imported-files", fileData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["imported-files"] });
    },
  });
}
