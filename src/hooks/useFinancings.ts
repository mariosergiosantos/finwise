import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Financing {
  id: string;
  name: string;
  type: string;
  institution?: string;
  total_amount: number;
  outstanding_amount: number;
  monthly_payment: number;
  interest_rate?: number;
  installments_total: number;
  installments_paid: number;
  start_date: string;
  end_date?: string;
  status: string;
}

export function useFinancings() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["financings", user?.id],
    queryFn: async () => {
      const response = await api.get<{ data: Financing[] }>("/financings");
      return response.data;
    },
    enabled: !!user,
  });
}

export function useCreateFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (financing: any) => {
      return api.post("/financings", financing);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["financings"] });
    },
  });
}

export function useUpdateFinancing() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: any) => {
      return api.put(`/financings/${id}`, updates);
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
      return api.delete(`/financings/${id}`);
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
      return api.post(`/financings/${id}/pay`, {});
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
      return api.get<any>("/financings/summary");
    },
    enabled: !!user,
  });
}
