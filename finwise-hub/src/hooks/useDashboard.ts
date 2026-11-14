import { useQuery } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

/**
 * Últimos 6 meses zerados, no mesmo formato do `/analytics/summary` (mês abreviado em
 * pt-BR). Antes era uma lista fixa "Jan…Jun" em inglês, que não batia com o mês corrente.
 */
export function emptyCashFlow(now = new Date()): { month: string; income: number; expenses: number }[] {
  return Array.from({ length: 6 }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1);
    return { month: date.toLocaleString("pt-BR", { month: "short" }), income: 0, expenses: 0 };
  });
}

export function useDashboardData() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["dashboard", user?.id, scope],
    queryFn: async () => {
      const stats = await api.get<{ income_cents: number; expenses_cents: number; balance_cents: number }>(withScope("/transactions/stats", scope));
      const cashFlow = await api.get<{ month: string; income: number; expenses: number }[]>(withScope("/analytics/summary", scope)).catch(() => []);

      return { 
        income: stats.income_cents / 100, 
        expenses: stats.expenses_cents / 100, 
        balance: stats.balance_cents / 100, 
        cashFlow: cashFlow.length > 0 ? cashFlow : emptyCashFlow(),
      };
    },
    enabled: !!user,
  });
}
