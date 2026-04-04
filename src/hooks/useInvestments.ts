import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

type Investment = Tables<"investments">;
type InvestmentInsert = TablesInsert<"investments">;
type InvestmentUpdate = TablesUpdate<"investments">;

export function useInvestments() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["investments", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investments")
        .select("*")
        .order("start_date", { ascending: false });
      if (error) throw error;
      return data as Investment[];
    },
    enabled: !!user,
  });
}

export function useInvestment(id: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["investment", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investments")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data as Investment;
    },
    enabled: !!user && !!id,
  });
}

export function useCreateInvestment() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (investment: Omit<InvestmentInsert, "user_id">) => {
      if (!user) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("investments")
        .insert({ ...investment, user_id: user.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
    },
  });
}

export function useUpdateInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: InvestmentUpdate & { id: string }) => {
      const { data, error } = await supabase
        .from("investments")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
    },
  });
}

export function useDeleteInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("investments").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
    },
  });
}

export function useInvestmentsSummary() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["investments-summary", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("investments")
        .select("amount, current_value, type, status")
        .eq("status", "active");
      if (error) throw error;
      
      const totalInvested = data.reduce((sum, inv) => sum + (inv.amount || 0), 0);
      const totalCurrentValue = data.reduce((sum, inv) => sum + (inv.current_value || inv.amount || 0), 0);
      const totalReturns = totalCurrentValue - totalInvested;
      const returnPercentage = totalInvested > 0 ? (totalReturns / totalInvested) * 100 : 0;

      const byType = data.reduce((acc, inv) => {
        if (!acc[inv.type]) acc[inv.type] = { invested: 0, current: 0 };
        acc[inv.type].invested += inv.amount || 0;
        acc[inv.type].current += inv.current_value || inv.amount || 0;
        return acc;
      }, {} as Record<string, { invested: number; current: number }>);

      return {
        totalInvested,
        totalCurrentValue,
        totalReturns,
        returnPercentage,
        byType,
        count: data.length,
      };
    },
    enabled: !!user,
  });
}
