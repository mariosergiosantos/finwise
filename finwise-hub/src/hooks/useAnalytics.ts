import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";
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

export function useAIInsights() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["ai-insights", user?.id],
    queryFn: async () => {
      return api.get<unknown[]>("/ai-insights");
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

/** Patrimônio no fim de um mês (o mês corrente é a situação de agora). */
export interface NetWorthMonth {
  /** YYYY-MM */
  month: string;
  accounts: number;
  /** Nulo = ainda não havia registro do valor naquele mês. */
  investments: number | null;
  financings: number | null;
  /** Dívida nos cartões, sempre positiva. */
  creditCards: number;
  total: number | null;
  estimated: boolean;
  current: boolean;
}

export function useNetWorthHistory(enabled = true) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    // Na família "accounts-summary" de propósito: tudo que muda saldo já a invalida.
    queryKey: ["accounts-summary", user?.id, scope, "net-worth-history"],
    queryFn: () => api.get<{ months: NetWorthMonth[] }>(withScope("/analytics/net-worth/history", scope)),
    enabled: !!user && enabled,
    retry: retryUnlessUpgradeRequired,
  });
}

export type IncomePlanPreset = '50-30-20' | '60-20-20' | '70-20-10' | 'custom';

/** Divisão da renda escolhida pelo usuário (sem escolha, o padrão 50-30-20). */
export interface IncomePlan {
  essentialPct: number;
  lifestylePct: number;
  futurePct: number;
  preset: IncomePlanPreset | string;
  isCustomized: boolean;
}

export type IncomeBucketKey = 'essential' | 'lifestyle' | 'future';

export interface IncomeBucket {
  key: IncomeBucketKey;
  amount: number;
  percent: number;
  targetPct: number;
  targetAmount: number;
  /** Essencial e Estilo de vida são tetos (`over`); Futuro é piso (`under`). */
  status: 'ok' | 'over' | 'under';
}

export type SavingsOpportunity =
  | { kind: 'subscription_increased'; name: string; amount: number; previousAmount: number }
  | { kind: 'subscription_duplicate'; name: string; amount: number; previousAmount: number }
  | { kind: 'budget_over'; name: string; amount: number; budgetLimit: number; excess: number };

export interface AnalyticsOverview {
  period: { month: number; year: number };
  totalSpent: number;
  totalIncome: number;
  plan: IncomePlan;
  buckets: IncomeBucket[];
  unclassified: {
    amount: number;
    percent: number;
    categories: { id: string | null; name: string; isSystem: boolean; amount: number }[];
  };
  changes: {
    monthsCompared: number;
    previousAverage: number | null;
    deltaPercent: number | null;
    categories: { category: string; current: number; average: number; delta: number }[];
  };
  savingsOpportunities: SavingsOpportunity[];
  spendingByCategory: { category: string; amount: number; percentage: number }[];
  topSubcategories: { subcategory: string; category: string; amount: number; percentage: number }[];
}

export function useAnalyticsOverview(month: number, year: number) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["analytics-overview", user?.id, scope, month, year],
    queryFn: () => api.get<AnalyticsOverview>(withScope(`/analytics/overview?month=${month}&year=${year}`, scope)),
    enabled: !!user,
    // Um 402 (sem a feature paga) é permanente até o usuário trocar de plano — tentar de
    // novo não muda o resultado. Sem isto, o retry padrão do TanStack Query mantém a query
    // presa fora de `isError` por vários segundos, e Analysis.tsx nunca chega a mostrar o
    // convite de upgrade (fica preso no estado de "carregando").
    retry: retryUnlessUpgradeRequired,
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

export function useIncomePlan() {
  const { user } = useAuth();

  return useQuery({
    // O plano é sempre de quem está olhando, também na visão familiar: sem `scope` na key.
    queryKey: ["income-plan", user?.id],
    queryFn: () => api.get<IncomePlan>("/analytics/income-plan"),
    enabled: !!user,
    retry: retryUnlessUpgradeRequired,
  });
}

export function useUpdateIncomePlan() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (plan: Pick<IncomePlan, "essentialPct" | "lifestylePct" | "futurePct"> & { preset: IncomePlanPreset }) =>
      api.put<IncomePlan>("/analytics/income-plan", plan),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["income-plan"] });
      queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
      queryClient.invalidateQueries({ queryKey: ["financial-rule"] });
    },
  });
}
