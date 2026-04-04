import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

type Financing = Tables<"financings">;
type FinancingInsert = TablesInsert<"financings">;
type FinancingUpdate = TablesUpdate<"financings">;

export function useFinancings() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["financings", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("financings")
        .select("*")
        .order("start_date", { ascending: false });
      if (error) throw error;
      return data as Financing[];
    },
    enabled: !!user,
  });
}

export function useFinancing(id: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["financing", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("financings")
        .select("*")
        .eq("id", id)
        .single();
      if (error) throw error;
      return data as Financing;
    },
    enabled: !!user && !!id,
  });
}

export function useCreateFinancing() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async (financing: Omit<FinancingInsert, "user_id">) => {
      if (!user) throw new Error("Not authenticated");
      const { data, error } = await supabase
        .from("financings")
        .insert({ ...financing, user_id: user.id })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
    },
  });
}

export function useUpdateFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: FinancingUpdate & { id: string }) => {
      const { data, error } = await supabase
        .from("financings")
        .update(updates)
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
    },
  });
}

export function useDeleteFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("financings").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
    },
  });
}

export function usePayFinancingInstallment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      // First get current financing
      const { data: financing, error: fetchError } = await supabase
        .from("financings")
        .select("*")
        .eq("id", id)
        .single();
      
      if (fetchError) throw fetchError;
      
      const newInstallmentsPaid = financing.installments_paid + 1;
      const newOutstandingAmount = Math.max(0, financing.outstanding_amount - financing.monthly_payment);
      const newStatus = newInstallmentsPaid >= financing.installments_total ? 'paid_off' : financing.status;
      
      const { data, error } = await supabase
        .from("financings")
        .update({
          installments_paid: newInstallmentsPaid,
          outstanding_amount: newOutstandingAmount,
          status: newStatus,
        })
        .eq("id", id)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
    },
  });
}

export function useFinancingsSummary() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["financings-summary", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("financings")
        .select("total_amount, outstanding_amount, monthly_payment, type, status, installments_total, installments_paid")
        .eq("status", "active");
      if (error) throw error;
      
      const totalDebt = data.reduce((sum, fin) => sum + (fin.outstanding_amount || 0), 0);
      const totalMonthlyPayment = data.reduce((sum, fin) => sum + (fin.monthly_payment || 0), 0);
      const totalOriginalAmount = data.reduce((sum, fin) => sum + (fin.total_amount || 0), 0);
      const totalPaid = totalOriginalAmount - totalDebt;
      const totalInstallmentsRemaining = data.reduce((sum, fin) => sum + (fin.installments_total - fin.installments_paid), 0);

      const byType = data.reduce((acc, fin) => {
        if (!acc[fin.type]) acc[fin.type] = { total: 0, outstanding: 0, monthly: 0 };
        acc[fin.type].total += fin.total_amount || 0;
        acc[fin.type].outstanding += fin.outstanding_amount || 0;
        acc[fin.type].monthly += fin.monthly_payment || 0;
        return acc;
      }, {} as Record<string, { total: number; outstanding: number; monthly: number }>);

      return {
        totalDebt,
        totalMonthlyPayment,
        totalOriginalAmount,
        totalPaid,
        totalInstallmentsRemaining,
        byType,
        count: data.length,
      };
    },
    enabled: !!user,
  });
}
