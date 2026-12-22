import { useMutation } from "@tanstack/react-query";
import { api } from "@/lib/api";

export interface ImportDuplicateItem {
  description: string;
  amount: number;
  type: "income" | "expense";
  /** AAAA-MM-DD */
  transactionDate: string;
}

export interface CheckImportDuplicatesInput {
  accountId: string | null;
  /** Mês da fatura (1-12) e ano: o servidor calcula o vencimento pelo ciclo do cartão. */
  referenceMonth?: number;
  referenceYear?: number;
  items: ImportDuplicateItem[];
}

/**
 * Pergunta ao servidor quais linhas de um arquivo a pessoa já tem lançadas (mesma conta, dia,
 * valor, tipo e descrição). Devolve um booleano por linha, na ordem enviada. É uma consulta
 * disparada pela ação do usuário, por isso uma mutation e não uma query.
 */
export function useCheckImportDuplicates() {
  return useMutation({
    mutationFn: (data: CheckImportDuplicatesInput) => api.post<{ duplicates: boolean[] }>("/transactions/duplicates", data),
  });
}
