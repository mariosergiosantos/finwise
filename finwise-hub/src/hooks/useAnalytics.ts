import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export function useMonthlyStats() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["monthly-stats", user?.id, scope],
    queryFn: async () => {
      return api.get<unknown>(withScope("/transactions/stats", scope));
    },
    enabled: !!user,
  });
}

export function useCategoryStats() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["category-stats", user?.id],
    queryFn: async () => {
      return api.get<unknown>("/analytics/categories").catch(() => ({}));
    },
    enabled: !!user,
  });
}

export function useAIInsights() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["ai-insights", user?.id],
    queryFn: async () => {
      return api.get<unknown[]>("/ai-insights").catch(() => []);
    },
    enabled: !!user,
  });
}

export function useGenerateAIInsights() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return api.post("/ai-insights/generate", {});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-insights"] });
    },
  });
}
export interface AnalyticsOverview {
  period: { month: number; year: number };
  totalSpent: number;
  totalIncome: number;
  financialRule: {
    totalIncome: number;
    essential: number;
    lifestyle: number;
    savings: number;
    essentialPercent: number;
    lifestylePercent: number;
    savingsPercent: number;
  };
  healthGoal: {
    score: number;
    status: 'excellent' | 'good' | 'warning' | 'critical';
    details: { essentialOk: boolean; lifestyleOk: boolean; savingsOk: boolean };
  };
  saasAnalysis: { name: string; lastAmount: number; nextExpectedDate: string; status: string }[];
  budgetAccuracy: {
    category: string;
    budgetLimit: number;
    actualSpent: number;
    remaining: number;
    varianceAmount: number;
    variancePercentage: number;
    isOverBudget: boolean;
  }[];
  spendingByCategory: { category: string; amount: number; percentage: number }[];
  topSubcategories: { subcategory: string; category: string; amount: number; percentage: number }[];
  spendingByInstitution: { institution: string; amount: number; percentage: number }[];
}

export function useAnalyticsOverview(month: number, year: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["analytics-overview", user?.id, scope, month, year],
    queryFn: () => api.get<AnalyticsOverview>(withScope(`/analytics/overview?month=${month}&year=${year}`, scope)),
    enabled: !!user,
  });
}

export function useFinancialRule(month: number, year: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["financial-rule", user?.id, scope, month, year],
    queryFn: async () => {
      return api.get<unknown>(withScope(`/analytics/financial-rule?month=${month}&year=${year}`, scope));
    },
    enabled: !!user,
  });
}

export function useSaaSHunter() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["saas-hunter", user?.id, scope],
    queryFn: async () => {
      return api.get<unknown[]>(withScope("/analytics/subscriptions", scope));
    },
    enabled: !!user,
  });
}

export function useBudgetVariance(month: number, year: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["budget-variance", user?.id, scope, month, year],
    queryFn: async () => {
      return api.get<unknown[]>(withScope(`/analytics/budget-variance?month=${month}&year=${year}`, scope));
    },
    enabled: !!user,
  });
}
