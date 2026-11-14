import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";

/** Lançamento fixo (sem fim) ou parcelado (`totalInstallments`), gerado mês a mês pelo servidor. */
export interface RecurringRule {
  id: string;
  description: string;
  amount: number;
  type: "income" | "expense";
  categoryId: string | null;
  category: string | null;
  account: string | null;
  /** Dia do mês em que o lançamento cai (ajustado nos meses mais curtos). */
  dayOfMonth: number;
  /** Nulo = fixo, sem data para acabar. */
  totalInstallments: number | null;
  /** Quantas ocorrências já viraram transação. */
  generated: number;
  /** Data (ISO) da próxima ocorrência. */
  nextDueDate: string;
  active: boolean;
}

export interface CreateRecurringInput {
  description: string;
  amount: number;
  type: "income" | "expense";
  categoryId: string;
  subCategoryId?: string | null;
  accountId?: string | null;
  /** Data da primeira ocorrência (YYYY-MM-DD); o dia dela é o dia do mês. */
  startDate: string;
  /** Preenchido = parcelado. */
  totalInstallments?: number | null;
}

/** Só busca quando `enabled`: a lista só interessa com o diálogo aberto. */
export function useRecurring(enabled = true) {
  const { user } = useAuth();

  return useQuery({
    queryKey: ["recurring", user?.id],
    queryFn: () => api.get<RecurringRule[]>("/transactions/recurring"),
    enabled: !!user && enabled,
  });
}

function useInvalidateAfterChange() {
  const queryClient = useQueryClient();

  return () => {
    queryClient.invalidateQueries({ queryKey: ["recurring"] });
    // As ocorrências que já venceram viram transações na hora: lista, totais, painel e saldos mudam.
    queryClient.invalidateQueries({ queryKey: ["transactions"] });
    queryClient.invalidateQueries({ queryKey: ["transactions-summary"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["accounts"] });
    queryClient.invalidateQueries({ queryKey: ["accounts-summary"] });
  };
}

export function useCreateRecurring() {
  const invalidate = useInvalidateAfterChange();

  return useMutation({
    // `generatedNow`: quantas ocorrências já venceram e viraram transação ao criar.
    mutationFn: (input: CreateRecurringInput) =>
      api.post<RecurringRule & { generatedNow: number }>("/transactions/recurring", input),
    onSuccess: invalidate,
  });
}

export function useSetRecurringActive() {
  const invalidate = useInvalidateAfterChange();

  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) =>
      api.patch<RecurringRule>(`/transactions/recurring/${id}`, { active }),
    onSuccess: invalidate,
    onError: (error: Error) => {
      toast.error(error.message || "Não foi possível alterar o lançamento.");
    },
  });
}

export function useDeleteRecurring() {
  const invalidate = useInvalidateAfterChange();

  return useMutation({
    mutationFn: (id: string) => api.delete(`/transactions/recurring/${id}`),
    onSuccess: invalidate,
    onError: (error: Error) => {
      toast.error(error.message || "Não foi possível excluir o lançamento.");
    },
  });
}
