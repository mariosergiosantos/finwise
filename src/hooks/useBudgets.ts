import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Budget {
  id: string;
  category: string;
  monthlyLimit: number;
  month?: number | null;
  year?: number | null;
}

export interface BudgetInput {
  category: string;
  monthlyLimit: number;
  month?: number | null;
  year?: number | null;
}

export function useBudgets() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["budgets", user?.id],
    queryFn: async () => {
      // Assuming GET /budgets exists or we will implement it
      return api.get<Budget[]>("/budgets").catch(() => []);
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
  const now = new Date();
  const m = month ?? now.getMonth() + 1;
  const y = year ?? now.getFullYear();

  return useQuery({
    queryKey: ["budget-spending", user?.id, m, y],
    queryFn: async () => {
      // We can get this from an analytics endpoint
      return api.get<Record<string, number>>(`/analytics/budget-spending?month=${m}&year=${y}`).catch(() => ({}));
    },
    enabled: !!user,
  });
}
