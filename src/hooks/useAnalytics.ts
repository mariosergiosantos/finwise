import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export function useMonthlyStats() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["monthly-stats", user?.id],
    queryFn: async () => {
      return api.get<any>("/transactions/stats");
    },
    enabled: !!user,
  });
}

export function useCategoryStats() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["category-stats", user?.id],
    queryFn: async () => {
      // Assuming GET /analytics/categories exists or we map to it
      return api.get<any>("/analytics/categories").catch(() => ({}));
    },
    enabled: !!user,
  });
}

export function useAIInsights() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["ai-insights", user?.id],
    queryFn: async () => {
      // Assuming GET /analytics/ai-insights exists
      return api.get<any[]>("/analytics/ai-insights").catch(() => []);
    },
    enabled: !!user,
  });
}

export function useGenerateAIInsights() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      // Assuming POST /analytics/ai-insights/generate exists
      return api.post("/analytics/ai-insights/generate", {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-insights"] });
    },
  });
}
export function useFinancialRule(month: number, year: number) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["financial-rule", user?.id, month, year],
    queryFn: async () => {
      return api.get<any>(`/analytics/financial-rule?month=${month}&year=${year}`);
    },
    enabled: !!user,
  });
}

export function useSaaSHunter() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["saas-hunter", user?.id],
    queryFn: async () => {
      return api.get<any[]>("/analytics/subscriptions");
    },
    enabled: !!user,
  });
}

export function useBudgetVariance(month: number, year: number) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["budget-variance", user?.id, month, year],
    queryFn: async () => {
      return api.get<any[]>(`/analytics/budget-variance?month=${month}&year=${year}`);
    },
    enabled: !!user,
  });
}
