import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope, withScope } from "@/hooks/useDataScope";
import { retryUnlessUpgradeRequired } from "@/lib/plan-gate";

export type ForecastOrigin = "scheduled" | "recurring" | "card_bill" | "installments" | "detected" | "financing";

export interface ForecastItem {
  /** Identifica a origem: ignorar vale para todas as datas dela (na fatura, só para a do mês). */
  key: string;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  type: "income" | "expense";
  amount: number;
  origin: ForecastOrigin;
  /** Fatura aberta: o valor ainda vai mudar. */
  partial: boolean;
  ignored: boolean;
}

export interface CashForecast {
  /** Falso: só há cartão ou investimento à vista, sem saldo para prever. */
  hasCashAccount: boolean;
  startBalance: number;
  days: Array<{
    date: string;
    /** Só com o que já é conhecido. */
    certain: number;
    /** Também com o gasto médio; nulo com pouco histórico. */
    realistic: number | null;
  }>;
  negativeOn: { certain: string | null; realistic: string | null };
  items: ForecastItem[];
  averageMonthlySpending: { accounts: number; cards: number } | null;
  /** Nomes dos cartões que ficaram fora por não terem dia de vencimento. */
  cardsWithoutCycle: string[];
}

export const FORECAST_PERIODS = [30, 60, 90] as const;
export type ForecastPeriod = (typeof FORECAST_PERIODS)[number];

export function useCashForecast(days: ForecastPeriod = 30) {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    // Na família "accounts-summary" de propósito: tudo que muda saldo já a invalida.
    queryKey: ["accounts-summary", user?.id, scope, "cash-forecast", days],
    queryFn: () => api.get<CashForecast>(withScope(`/analytics/cash-forecast?days=${days}`, scope)),
    enabled: !!user,
    retry: retryUnlessUpgradeRequired,
  });
}

/** Tira um item da previsão ou volta a contá-lo. */
export function useIgnoreForecastItem() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ itemKey, ignored }: { itemKey: string; ignored: boolean }) =>
      ignored
        ? api.post("/analytics/cash-forecast/ignored", { itemKey })
        : api.delete(`/analytics/cash-forecast/ignored?itemKey=${encodeURIComponent(itemKey)}`),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["accounts-summary"] }),
    onError: () => {
      toast.error("Não foi possível atualizar a previsão. Tente novamente.");
    },
  });
}
