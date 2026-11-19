import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useDataScope } from "@/hooks/useDataScope";
import type { ExclusionReason } from "@/hooks/useTransactions";

export interface TransferSuggestionItem {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Em reais. */
  amount: number;
  description: string;
  accountName: string;
}

export interface TransferSuggestion {
  id: string;
  kind: "pair" | "self_pix";
  reason: ExclusionReason;
  expense: TransferSuggestionItem;
  income: TransferSuggestionItem | null;
}

export type TransferSuggestionAction = "accept" | "dismiss";

/** Sugestões de transferência pendentes. Só existem na visão própria: fora dela nem pergunta ao backend. */
export function useTransferSuggestions() {
  const { user } = useAuth();
  const { scope } = useDataScope();

  return useQuery({
    queryKey: ["transfer-suggestions", user?.id, scope],
    queryFn: async () => {
      const response = await api.get<{ data: TransferSuggestion[] }>("/transactions/transfer-suggestions");
      return response.data;
    },
    enabled: !!user && scope === "self",
  });
}

const AFFECTED_FAMILIES = [
  "transfer-suggestions",
  "transactions",
  "transactions-summary",
  "dashboard",
  "accounts",
  "accounts-summary",
  "analytics-overview",
  "monthly-stats",
  "budgets",
  "budget-spending",
  "budget-variance",
  "income-plan",
  "ai-insights",
  "goals",
  "goals-summary",
];

/** Confirma (a transação sai dos totais) ou descarta (continua contando) uma sugestão. */
export function useResolveTransferSuggestion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: TransferSuggestionAction }) =>
      api.post<{ ok: boolean }>(`/transactions/transfer-suggestions/${id}/${action}`, {}),
    onSuccess: () => {
      for (const key of AFFECTED_FAMILIES) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (error: unknown) => {
      const gone = error instanceof ApiError && (error.status === 404 || error.status === 409);
      toast.error(gone ? error.message : "Não foi possível concluir. Tente novamente.");
      // A sugestão sumiu ou mudou: atualiza a lista para ela desaparecer.
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
    },
  });
}
