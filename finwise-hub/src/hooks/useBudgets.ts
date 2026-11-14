import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Budget {
  id: string;
  userId?: string;
  sharedWithFamily?: boolean;
  categoryId: string;
  category: string;
  monthlyLimit: number;
  month?: number | null;
  year?: number | null;
}

export interface BudgetInput {
  categoryId: string;
  monthlyLimit: number;
  month?: number | null;
  year?: number | null;
  sharedWithFamily?: boolean;
}

type RawCategoryField = string | { id: string; name: string; [key: string]: unknown };

interface RawBudget {
  id: string;
  userId?: string;
  sharedWithFamily?: boolean;
  categoryId: string;
  category: RawCategoryField;
  monthlyLimit: number;
  month?: number | null;
  year?: number | null;
}

function normalizeCategoryName(cat: RawCategoryField): string {
  return typeof cat === 'string' ? cat : (cat?.name ?? '');
}

function normalizeCategoryId(raw: RawBudget): string {
  if (raw.categoryId) return raw.categoryId;
  const cat = raw.category;
  return typeof cat === 'object' && cat !== null ? cat.id : '';
}

/** Orçamentos vigentes no mês (padrão: o atual): um por categoria, o limite que valia na época. */
export function useBudgets(month?: number, year?: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const period = month && year ? `?month=${month}&year=${year}` : "";

  return useQuery({
    queryKey: ["budgets", user?.id, scope, month ?? null, year ?? null],
    queryFn: async (): Promise<Budget[]> => {
      const raw = await api.get<RawBudget[]>(withScope(`/budgets${period}`, scope)).catch(() => [] as RawBudget[]);
      return raw.map(b => ({
        ...b,
        categoryId: normalizeCategoryId(b),
        category: normalizeCategoryName(b.category),
      }));
    },
    enabled: !!user,
  });
}

export function useUpsertBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (budget: BudgetInput) => {
      return api.post("/budgets/upsert", budget);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useDeleteBudget() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/budgets/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

export function useBudgetSpending(month?: number, year?: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const now = new Date();
  const m = month ?? now.getMonth() + 1;
  const y = year ?? now.getFullYear();

  return useQuery({
    queryKey: ["budget-spending", user?.id, scope, m, y],
    queryFn: async () => {
      // We can get this from an analytics endpoint
      return api.get<Record<string, number>>(withScope(`/analytics/budget-spending?month=${m}&year=${y}`, scope)).catch(() => ({}));
    },
    enabled: !!user,
  });
}
