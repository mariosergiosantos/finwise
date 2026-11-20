import { useQuery } from "@tanstack/react-query";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { currentPeriod, previousPeriod, type MonthPeriod } from "@/lib/period";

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

interface RawStats {
  income_cents: number;
  expenses_cents: number;
  balance_cents: number;
}

const toTotals = (stats: RawStats) => ({
  income: stats.income_cents / 100,
  expenses: stats.expenses_cents / 100,
  balance: stats.balance_cents / 100,
});

/**
 * Totais do mês escolhido (padrão: o atual), os do mês anterior para comparar, e o fluxo de
 * caixa dos 6 meses que terminam no mês escolhido.
 */
export function useDashboardData(period: MonthPeriod = currentPeriod()) {
  const { user } = useAuth();
  const { scope } = useDataScope();
  const previous = previousPeriod(period);
  const query = (path: string, { month, year }: MonthPeriod) => withScope(`${path}?month=${month}&year=${year}`, scope);

  return useQuery({
    queryKey: ["dashboard", user?.id, scope, period.year, period.month],
    queryFn: async () => {
      const [stats, previousStats, cashFlow] = await Promise.all([
        api.get<RawStats>(query("/transactions/stats", period)),
        // Sem o mês anterior não há comparação, mas o painel segue de pé.
        api.get<RawStats>(query("/transactions/stats", previous)).catch(() => null),
        // Sem o fluxo de caixa o painel falha como um todo (e mostra o erro), em vez de exibir um gráfico vazio.
        api.get<{ month: string; income: number; expenses: number }[]>(query("/analytics/summary", period)),
      ]);

      return {
        ...toTotals(stats),
        previous: previousStats ? toTotals(previousStats) : null,
        cashFlow: cashFlow.length > 0 ? cashFlow : emptyCashFlow(new Date(period.year, period.month - 1, 1)),
      };
    },
    enabled: !!user,
  });
}
