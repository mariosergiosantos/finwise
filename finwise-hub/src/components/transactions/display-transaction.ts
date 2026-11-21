import type { ExclusionReason } from "@/hooks/useTransactions";

export interface DisplayTransaction {
  id: string;
  userId?: string;
  date: string;
  description: string;
  category: string;
  categoryId?: string;
  subCategory: string | null;
  subCategoryId?: string;
  type: 'income' | 'expense';
  amount: number;
  account: string;
  /** Tipo da conta, para mostrar "Banco | Poupança" quando há contas de mesmo nome. */
  accountType?: string;
  accountId?: string;
  status: 'confirmed' | 'pending' | 'review';
  connected: boolean;
  excludedFromTotals: boolean;
  /** Por que está fora dos totais (`null` quando conta normalmente ou o motivo é desconhecido). */
  exclusionReason?: ExclusionReason | null;
  /** Uma das duas pontas de uma transferência entre contas. */
  isTransfer: boolean;
  /** Movimento de um aporte em meta (também é uma transferência, com selo e exclusão próprios). */
  isGoalContribution: boolean;
  /** Ponta única de um aporte ou resgate de investimento (a outra metade é a própria posição). */
  isInvestmentMovement?: boolean;
  /** Texto da parcela ("3/10"), quando a transação é uma parcela. */
  installment: string | null;
  /** Sugestão da IA com baixa confiança, ainda não confirmada por você. */
  needsReview: boolean;
}
