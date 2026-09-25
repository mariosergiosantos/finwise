import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";

export interface Investment {
  id: string;
  userId?: string;
  sharedWithFamily?: boolean;
  description?: string | null;
  name: string;
  type: string;
  institution?: string;
  amount: number;
  currentValue?: number;
  startDate: string;
  endDate?: string;
  rate?: number;
  rateType?: string;
  status: string;
}

export function useInvestments(page: number = 1, limit: number = 20) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["investments", user?.id, scope, page, limit],
    queryFn: async () => {
      const response = await api.get<{ data: Investment[], meta: { page: number, limit: number, total: number } }>(withScope(`/investments?page=${page}&limit=${limit}`, scope));
      return response;
    },
    enabled: !!user,
    // Patrimônio é do plano pago: o 402 é permanente até o upgrade (ver plan-gate.ts).
    retry: retryUnlessUpgradeRequired,
  });
}

export function useCreateInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (investment: Omit<Investment, 'id'>) => {
      return api.post("/investments", investment);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export function useUpdateInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: Partial<Investment> & { id: string }) => {
      return api.put(`/investments/${id}`, updates);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export function useDeleteInvestment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) => {
      return api.delete(`/investments/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["investments"] });
      queryClient.invalidateQueries({ queryKey: ["investments-summary"] });
    },
  });
}

export interface InvestmentSummary {
  totalInvested: number;
  totalCurrentValue: number;
  totalReturns: number;
  returnPercentage: number;
  byType: Record<string, { invested: number; current: number }>;
  byInstitution: Record<string, { invested: number; current: number }>;
  count: number;
}

export function useInvestmentsSummary() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["investments-summary", user?.id, scope],
    queryFn: async () => {
      return api.get<InvestmentSummary>(withScope("/investments/summary", scope));
    },
    enabled: !!user,
    retry: retryUnlessUpgradeRequired,
  });
}
