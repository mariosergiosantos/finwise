import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: string;
  subCategory?: string;
  transactionDate: string;
  status: 'pending' | 'confirmed' | 'cancelled' | 'review';
}

export function useTransactions() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["transactions", user?.id],
    queryFn: async () => {
      const response = await api.get<{ data: Transaction[] }>("/transactions");
      return response.data;
    },
    enabled: !!user,
  });
}

export function useCreateTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tx: any) => {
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
    mutationFn: async ({ id, ...updates }: any) => {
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
    mutationFn: async (txs: any[]) => {
      // Backend should support batch create, or we do it one by one
      // For now, assuming backend has a way or we just do it sequentially
      // In Fastify we didn't implement bulk, so let's just do a loop for now or implement bulk in backend
      const results = [];
      for (const tx of txs) {
        results.push(await api.post("/transactions", tx));
      }
      return results;
    },
    onSuccess: () => {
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
      return api.get<any[]>("/imported-files").catch(() => []);
    },
    enabled: !!user,
  });
}

export function useCreateImportedFile() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (fileData: any) => {
      return api.post("/imported-files", fileData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["imported-files"] });
    },
  });
}
