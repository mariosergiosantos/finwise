import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

type Budget = Tables<"budgets">;
type BudgetInsert = TablesInsert<"budgets">;

export function useBudgets(month?: number, year?: number) {
  const { user } = useAuth();
  const now = new Date();
  const m = month ?? now.getMonth() + 1;
  const y = year ?? now.getFullYear();

  return useQuery({
    queryKey: ["budgets", user?.id, m, y],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("budgets")
        .select("*")
        .eq("month", m)
        .eq("year", y)
        .order("category");
      if (error) throw error;
      return data as Budget[];
    },
    enabled: !!user,
  });
}

export function useUpsertBudget() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (budget: Omit<BudgetInsert, "user_id">) => {
      if (!user) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("budgets")
        .upsert({ ...budget, user_id: user.id }, { onConflict: "user_id,category,month,year" })
        .select()
        .single();
      if (error) throw error;
      return data;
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
      const { error } = await supabase.from("budgets").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budgets"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
}

// Get spent amounts per category from transactions for a given month/year
export function useBudgetSpending(month?: number, year?: number) {
  const { user } = useAuth();
  const now = new Date();
  const m = month ?? now.getMonth() + 1;
  const y = year ?? now.getFullYear();

  const startDate = `${y}-${String(m).padStart(2, '0')}-01`;
  const endDate = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`;

  return useQuery({
    queryKey: ["budget-spending", user?.id, m, y],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("category, amount")
        .eq("type", "expense")
        .gte("transaction_date", startDate)
        .lt("transaction_date", endDate);
      if (error) throw error;

      const spending: Record<string, number> = {};
      for (const tx of data) {
        spending[tx.category] = (spending[tx.category] || 0) + Number(tx.amount);
      }
      return spending;
    },
    enabled: !!user,
  });
}
