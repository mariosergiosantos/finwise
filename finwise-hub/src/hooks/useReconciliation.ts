import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";

/** Linha da fatura (arquivo do banco). Em parcelas, `date` é a data da compra original. */
export interface ReconcileStatementLine {
  line: number;
  date: string;
  description: string;
  amount: number;
  type: "expense" | "income";
  installmentNumber: number | null;
  installmentsTotal: number | null;
  cardLast4: string | null;
}

/** Transação já gravada no app para a mesma fatura. */
export interface ReconcileAppRow {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: "expense" | "income";
  source: string;
  installmentNumber: number | null;
  installmentsTotal: number | null;
}

export interface ReconciliationPreview {
  account: { id: string; name: string };
  file: {
    name: string;
    dueDate: string | null;
    lineCount: number;
    ignored: { line: number; description: string; reason: string }[];
  };
  totals: {
    /** Líquido do arquivo: compras menos créditos. */
    file: number;
    purchases?: number;
    credits?: number;
    app: number;
    bank: number | null;
    expected: number | null;
    expectedSource: "informado" | "arquivo" | "banco" | null;
    /** Quanto da fatura ainda não está no app (positivo) ou sobra nele (negativo). */
    difference: number;
  };
  integrity: { checked: boolean; ok: boolean; message: string | null };
  counts: { matched: number; probable: number; missing: number; extra: number };
  probable: { statement: ReconcileStatementLine; app: ReconcileAppRow }[];
  missing: ReconcileStatementLine[];
  extra: ReconcileAppRow[];
}

export interface ReconciliationPreviewInput {
  file: File;
  accountId: string;
  /** Mês (1-12) e ano de vencimento da fatura. */
  month: number;
  year: number;
  /** Total da fatura digitado, opcional (o arquivo e o banco já costumam informar). */
  statementTotal?: string;
}

/**
 * Compara a fatura em arquivo (.xlsx/.csv) com as transações do app. É uma ação do usuário que só lê:
 * não guarda nada em cache nem grava transações.
 */
export function useReconciliationPreview() {
  return useMutation({
    mutationFn: ({ file, accountId, month, year, statementTotal }: ReconciliationPreviewInput) =>
      api.upload<ReconciliationPreview>("/transactions/reconciliation/preview", file, {
        accountId,
        month: String(month),
        year: String(year),
        ...(statementTotal?.trim() ? { statementTotal: statementTotal.trim() } : {}),
      }),
  });
}

export interface ReconciliationApplyInput extends ReconciliationPreviewInput {
  /** Números das linhas do arquivo a inserir no app. */
  addLines: number[];
  /** Ids das transações do app a excluir dos totais. */
  excludeIds: string[];
}

export interface ReconciliationApplyResult {
  added: number;
  excluded: number;
  /** O que foi pedido mas já não era divergência (por exemplo, já corrigido numa aplicação anterior). */
  skipped: { lines: number[]; ids: string[] };
  /** Import criado com as linhas inseridas: excluí-lo desfaz as inserções. */
  importedFileId: string | null;
  /** A conciliação refeita depois das correções. */
  preview: ReconciliationPreview;
}

/**
 * Aplica as correções que a pessoa confirmou. O arquivo vai de novo: o servidor refaz a comparação e só aceita
 * inserir o que falta e excluir o que sobra. Atualiza o que depende das transações e dos totais.
 */
export function useApplyReconciliation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ file, accountId, month, year, statementTotal, addLines, excludeIds }: ReconciliationApplyInput) =>
      api.upload<ReconciliationApplyResult>("/transactions/reconciliation/apply", file, {
        accountId,
        month: String(month),
        year: String(year),
        ...(statementTotal?.trim() ? { statementTotal: statementTotal.trim() } : {}),
        addLines: JSON.stringify(addLines),
        excludeIds: JSON.stringify(excludeIds),
      }),
    onSuccess: () => {
      for (const key of ["transactions", "transactions-summary", "dashboard", "imported-files", "accounts", "accounts-summary", "analytics"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });
}
