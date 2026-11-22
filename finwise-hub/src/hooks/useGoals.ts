import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export type GoalType = "savings" | "debt_payoff" | "spending_limit" | "income";
export type GoalStatus = "active" | "completed" | "archived";

export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  savings: "Poupança",
  debt_payoff: "Quitação de dívida",
  spending_limit: "Limite de gasto",
  income: "Meta de renda",
};

export interface Goal {
  id: string;
  userId: string;
  name: string;
  description?: string | null;
  type: GoalType;
  targetAmount: number;
  startDate: string;
  targetDate?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  color?: string | null;
  icon?: string | null;
  status: GoalStatus;
  sharedWithFamily?: boolean;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  currentAmount: number;
  percentage: number;
  remainingAmount: number;
  daysRemaining: number | null;
  isOverdue: boolean;
  linkedAccountBalance?: number;
}

export interface GoalContribution {
  id: string;
  userId: string;
  goalId: string;
  amount: number;
  note?: string | null;
  contributedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface GoalDetail extends Goal {
  contributions: GoalContribution[];
}

export interface GoalsSummary {
  totalGoals: number;
  activeCount: number;
  completedCount: number;
  totalCurrentAmount: number;
  totalTargetAmount: number;
  goals: Goal[];
}

export interface CreateGoalInput {
  name: string;
  description?: string | null;
  type?: GoalType;
  targetAmount: number;
  startDate?: string;
  targetDate?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  color?: string | null;
  icon?: string | null;
  sharedWithFamily?: boolean;
}

export type UpdateGoalInput = Partial<CreateGoalInput> & { id: string };

export interface CreateGoalContributionInput {
  goalId: string;
  amount: number;
  note?: string | null;
  contributedAt?: string;
  /** Conta de onde saiu o dinheiro; sem ela o aporte só soma no progresso da meta. */
  fromAccountId?: string | null;
}

export function useGoals(status?: GoalStatus, includeArchived: boolean = false) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["goals", user?.id, scope, status, includeArchived],
    queryFn: () => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      params.set("includeArchived", String(includeArchived));
      return api.get<Goal[]>(withScope(`/goals?${params.toString()}`, scope));
    },
    enabled: !!user,
  });
}

export function useGoalsSummary() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["goals-summary", user?.id, scope],
    queryFn: () => api.get<GoalsSummary>(withScope("/goals/summary", scope)),
    enabled: !!user,
  });
}

export function useGoal(id: string | undefined) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["goal", user?.id, scope, id],
    queryFn: () => api.get<GoalDetail>(withScope(`/goals/${id}`, scope)),
    enabled: !!user && !!id,
  });
}

function invalidateGoalQueries(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["goals"] });
  queryClient.invalidateQueries({ queryKey: ["goal"] });
  queryClient.invalidateQueries({ queryKey: ["goals-summary"] });
  queryClient.invalidateQueries({ queryKey: ["dashboard"] });
}

/**
 * Aporte com conta de origem (e a exclusão dele) também mexe em saldo e transações: além das
 * metas, atualiza as contas e a lista de transações.
 */
function invalidateMoneyQueries(queryClient: ReturnType<typeof useQueryClient>) {
  invalidateGoalQueries(queryClient);
  queryClient.invalidateQueries({ queryKey: ["accounts"] });
  queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
  queryClient.invalidateQueries({ queryKey: ["transactions"] });
  queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
  // O aporte entra no "Futuro" da Análise (plano da renda).
  queryClient.invalidateQueries({ queryKey: ["analytics-overview"] });
  queryClient.invalidateQueries({ queryKey: ["financial-rule"] });
}

export function useCreateGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateGoalInput) => api.post<Goal>("/goals", data),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useUpdateGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, ...data }: UpdateGoalInput) => api.put<Goal>(`/goals/${id}`, data),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useCompleteGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.post<Goal>(`/goals/${id}/complete`, {}),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useArchiveGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.post<Goal>(`/goals/${id}/archive`, {}),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useUnarchiveGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.post<Goal>(`/goals/${id}/unarchive`, {}),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useDeleteGoal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => api.delete<void>(`/goals/${id}`),
    onSuccess: () => invalidateGoalQueries(queryClient),
  });
}

export function useAddContribution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ goalId, ...data }: CreateGoalContributionInput) =>
      api.post<{ contribution: GoalContribution; goal: Goal; transferGroupId?: string }>(`/goals/${goalId}/contributions`, data),
    onSuccess: () => invalidateMoneyQueries(queryClient),
  });
}

export function useDeleteContribution() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ goalId, contributionId }: { goalId: string; contributionId: string }) =>
      api.delete<void>(`/goals/${goalId}/contributions/${contributionId}`),
    onSuccess: () => invalidateMoneyQueries(queryClient),
  });
}
