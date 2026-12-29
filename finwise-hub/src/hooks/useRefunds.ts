import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

export interface RefundCandidate {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  /** Em reais. */
  amount: number;
  description: string;
  accountName: string;
  /** Quanto ainda pode ser abatido (o resto já foi estornado ou devolvido). */
  remaining: number;
}

/**
 * Lançamentos que `transactionId` pode estar desfazendo. A chave começa por "transactions" para as mutations que
 * mexem em lançamentos já a invalidarem. `null` não consulta (diálogo fechado).
 */
export function useRefundCandidates(transactionId: string | null, search: string) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["transactions", user?.id, "refund-candidates", transactionId, search],
    queryFn: () => {
      const query = search ? `?search=${encodeURIComponent(search)}` : "";
      return api.get<{ remaining: number; candidates: RefundCandidate[] }>(`/transactions/${transactionId}/refund-candidates${query}`);
    },
    enabled: !!user && transactionId !== null,
  });
}

// O abatimento muda gasto, receita e orçamento do mês do original. O saldo das contas não muda, mas a previsão de
// caixa (na família "accounts-summary") usa o gasto médio líquido.
const AFFECTED_FAMILIES = [
  "accounts-summary",
  "transactions",
  "transactions-summary",
  "transfer-suggestions",
  "dashboard",
  "monthly-stats",
  "analytics-overview",
  "financial-rule",
  "budgets",
  "budget-spending",
  "budget-variance",
  "ai-insights",
  "goals",
  "goal",
  "goals-summary",
];

function useRefundMutation<TInput>(mutationFn: (input: TInput) => Promise<unknown>) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn,
    // Também no erro: um 404 ou 409 quer dizer que a lista na tela está velha.
    onSettled: () => {
      for (const key of AFFECTED_FAMILIES) queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: (error: unknown) => {
      const refused = error instanceof ApiError && (error.status === 404 || error.status === 409);
      toast.error(refused ? error.message : "Não foi possível concluir. Tente novamente.");
    },
  });
}

/** Abate o estorno (ou a devolução) `id` dos lançamentos originais escolhidos. */
export function useLinkRefund() {
  return useRefundMutation(({ id, originalIds }: { id: string; originalIds: string[] }) =>
    api.post(`/transactions/${id}/refund-links`, { originalIds }));
}

/** Desfaz os vínculos do lançamento, por qualquer um dos lados. */
export function useUnlinkRefund() {
  return useRefundMutation((id: string) => api.delete(`/transactions/${id}/refund-links`));
}
