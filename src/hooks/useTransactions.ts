import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  categoryId?: string;
  subCategoryId?: string;
  category: string;
  subCategory?: string;
  transactionDate: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'review';
  account?: string;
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
  account?: string;
}

type RawCategoryField = string | { id: string; name: string; [key: string]: unknown };

interface RawTransaction extends Omit<Transaction, 'category' | 'subCategory'> {
  category: RawCategoryField;
  subCategory?: RawCategoryField;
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
  account?: string,
) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["transactions", user?.id, month, year, page, limit, category, type, search, subCategory, account],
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
      if (account && account !== 'all') params.append('account', account);

      const response = await api.get<{ data: RawTransaction[], meta: { page: number, limit: number, total: number } }>(`/transactions?${params.toString()}`);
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
  account?: string,
) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["transactions-summary", user?.id, month, year, category, type, search, subCategory, account],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (month && month !== 'all') params.append('month', month);
      if (year && year !== 'all') params.append('year', year);
      if (category && category !== 'all') params.append('category_id', category);
      if (type && type !== 'all') params.append('type', type);
      if (search) params.append('search', search);
      if (subCategory && subCategory !== 'all') params.append('sub_category', subCategory);
      if (account && account !== 'all') params.append('account', account);

      const response = await api.get<{
        totalExpenses: number,
        totalIncome: number,
        balance: number,
        categoryBreakdown: { name: string, total: number }[]
      }>(`/transactions/summary?${params.toString()}`);
      return response;
    },
    enabled: !!user,
  });
}

export function useAnalyticsTransactions() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["transactions", user?.id],
    queryFn: async () => {
      const response = await api.get<{ data: RawTransaction[] }>("/transactions/analytics");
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
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export interface Category {
  id: string;
  name: string;
  parentId?: string | null;
  children?: Category[];
}

function flattenCategories(categories: Category[]): Category[] {
  return categories.flatMap(category => [
    category,
    ...(category.children ? flattenCategories(category.children) : []),
  ]);
}

export function useCategories() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["categories", user?.id],
    queryFn: async () => {
      const response = await api.get<Category[]>("/categories");
      return flattenCategories(response);
    },
    enabled: !!user,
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
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useImportedFiles() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["imported-files", user?.id],
    queryFn: async () => {
      return api.get<unknown[]>("/imported-files").catch(() => []);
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
