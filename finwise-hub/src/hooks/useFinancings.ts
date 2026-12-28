import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";

export interface Financing {
  id: string;
  userId?: string;
  sharedWithFamily?: boolean;
  name: string;
  type: string;
  institution?: string;
  /** Instituição cadastrada (core-finance); `institution` é a cópia do nome. */
  institution_id?: string | null;
  total_amount: number;
  outstanding_amount: number;
  monthly_payment: number;
  interest_rate?: number;
  installments_total: number;
  installments_paid: number;
  start_date: string;
  end_date?: string;
  status: string;
  description?: string | null;
  /** `open_finance`: vem do banco e só a sincronização altera. */
  source?: "manual" | "open_finance";
}

export function useFinancings(page: number = 1, limit: number = 20) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["financings", user?.id, scope, page, limit],
    queryFn: async () => {
      const response = await api.get<{ data: Financing[], meta: { page: number, limit: number, total: number } }>(withScope(`/financings?page=${page}&limit=${limit}`, scope));
      return response;
    },
    enabled: !!user,
    // Patrimônio é do plano pago: o 402 é permanente até o upgrade (ver plan-gate.ts).
    retry: retryUnlessUpgradeRequired,
  });
}

export function useCreateFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (financing: Omit<Financing, 'id'>) => {
      return api.post("/financings", financing);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
      queryClient.invalidateQueries({ queryKey: ["financings-summary"] });
      // Patrimônio e previsão de caixa.
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useUpdateFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Financing> & { id: string }) => {
      return api.put(`/financings/${id}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
      queryClient.invalidateQueries({ queryKey: ["financings-summary"] });
      // Patrimônio e previsão de caixa.
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

export function useDeleteFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/financings/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
      queryClient.invalidateQueries({ queryKey: ["financings-summary"] });
      // Patrimônio e previsão de caixa.
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

/** Corrige o saldo devedor (e as parcelas pagas); o pagamento em si aparece nas transações da conta. */
export function useUpdateFinancingBalance() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...balance }: { id: string; outstanding_amount: number; installments_paid?: number }) => {
      return api.post(`/financings/${id}/balance`, balance);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
      queryClient.invalidateQueries({ queryKey: ["financings-summary"] });
      // Patrimônio e previsão de caixa.
      queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
    },
  });
}

/** Resposta de GET /financings/summary (so financiamentos ativos). */
export interface FinancingsSummary {
  totalDebt: number;
  totalMonthlyPayment: number;
  totalOriginalAmount: number;
  totalPaid: number;
  totalInstallmentsRemaining: number;
  byType: Record<string, { total: number; outstanding: number; monthly: number }>;
  count: number;
}

export function useFinancingsSummary() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["financings-summary", user?.id, scope],
    queryFn: async () => {
      return api.get<FinancingsSummary>(withScope("/financings/summary", scope));
    },
    enabled: !!user,
    retry: retryUnlessUpgradeRequired,
  });
}
