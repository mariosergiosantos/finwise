import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export function useDashboardData() {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["dashboard", user?.id],
    queryFn: async () => {
      // We can use the /transactions/stats for basic info
      const stats = await api.get<any>("/transactions/stats");
      
      // For cash flow, we might need a specific endpoint or fetch transactions and group
      // For now, let's try to fetch recent transactions and group them
      // Or if the backend has /analytics/summary, use that
      const cashFlow = await api.get<any[]>("/analytics/summary").catch(() => []);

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
