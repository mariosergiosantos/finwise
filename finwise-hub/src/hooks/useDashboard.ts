import { useQuery } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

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
        cashFlow: cashFlow.length > 0 ? cashFlow : [
          { month: "Jan", income: 0, expenses: 0 },
          { month: "Feb", income: 0, expenses: 0 },
          { month: "Mar", income: 0, expenses: 0 },
          { month: "Apr", income: 0, expenses: 0 },
          { month: "May", income: 0, expenses: 0 },
          { month: "Jun", income: 0, expenses: 0 },
        ]
      };
    },
    enabled: !!user,
  });
}
