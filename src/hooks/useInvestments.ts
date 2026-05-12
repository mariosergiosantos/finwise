import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Investment {
  id: string;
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

  return useQuery({
    queryKey: ["investments", user?.id, page, limit],
    queryFn: async () => {
      const response = await api.get<{ data: Investment[], meta: { page: number, limit: number, total: number } }>(`/investments?page=${page}&limit=${limit}`);
      return response;
    },
    enabled: !!user,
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

  return useQuery({
    queryKey: ["investments-summary", user?.id],
    queryFn: async () => {
      return api.get<InvestmentSummary>("/investments/summary");
    },
    enabled: !!user,
  });
}
