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
  "financial-rule",
];

function invalidateAffected(queryClient: ReturnType<typeof useQueryClient>) {
  for (const key of AFFECTED_FAMILIES) queryClient.invalidateQueries({ queryKey: [key] });
}

/** Confirma (a transação sai dos totais) ou descarta (continua contando) uma sugestão. */
export function useResolveTransferSuggestion() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: TransferSuggestionAction }) =>
      api.post<{ ok: boolean }>(`/transactions/transfer-suggestions/${id}/${action}`, {}),
    onSuccess: () => {
      invalidateAffected(queryClient);
    },
    onError: (error: unknown) => {
      const gone = error instanceof ApiError && (error.status === 404 || error.status === 409);
      toast.error(gone ? error.message : "Não foi possível concluir. Tente novamente.");
      // A sugestão sumiu ou mudou: atualiza a lista para ela desaparecer.
      queryClient.invalidateQueries({ queryKey: ["transfer-suggestions"] });
    },
  });
}

/**
 * Descarta várias sugestões de uma vez (ex.: as alternativas de uma saída ambígua). É um único
 * estado pendente, no máximo um aviso e uma só rodada de invalidação. Um 404 significa que a
 * sugestão já saiu da lista, então conta como sucesso.
 */
export function useDismissTransferSuggestions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.allSettled(
        ids.map((id) => api.post<{ ok: boolean }>(`/transactions/transfer-suggestions/${id}/dismiss`, {})),
      );
      const failures = results.filter(
        (r) => r.status === "rejected" && !(r.reason instanceof ApiError && r.reason.status === 404),
      ).length;
      if (failures > 0) {
        toast.error(
          failures === 1
            ? "1 sugestão não pôde ser dispensada."
            : `${failures} sugestões não puderam ser dispensadas.`,
        );
      }
      return { failures };
    },
    // Sucesso ou não, a lista é recarregada.
    onSettled: () => invalidateAffected(queryClient),
  });
}
