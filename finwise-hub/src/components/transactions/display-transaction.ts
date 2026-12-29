import type { ExclusionReason, RefundLink } from "@/hooks/useTransactions";

export interface DisplayTransaction {
  id: string;
  userId?: string;
  date: string;
  /** Dia da compra original; ausente quando é o mesmo de `date`. */
  purchaseDate?: string | null;
  /** Mês em que a fatura do cartão vence; ausente ou `null` quando vale a data da compra. */
  billingMonth?: string | null;
  /** Preenchido quando o mês da fatura foi ajustado à mão. */
  billingMonthLockedAt?: string | null;
  /** Vencimento dessa fatura. */
  invoiceDueDate?: string | null;
  /** Carimbo ISO da criação (data + HH:MM); o dia do lançamento continua em `date`. */
  createdAt?: string;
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
  /** Quanto foi anulado por estorno ou devolução (já descontado dos totais). */
  offsetAmount?: number;
  refundRole?: 'refund' | 'original' | null;
  refundOf?: RefundLink[];
  refundedBy?: RefundLink[];
}

/**
 * Lançamento ainda pendente com data depois de hoje: no cartão são as parcelas que o banco já
 * informa e que ainda não foram cobradas. A lista as mostra como "Prevista", não como "Pendente".
 */
export function isForecast(tx: Pick<DisplayTransaction, 'status' | 'date'>, now: Date = new Date()): boolean {
  if (tx.status !== 'pending') return false;
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return tx.date.slice(0, 10) > today;
}

/** Texto do selo de um lançamento que não está confirmado. */
export function statusBadgeLabel(tx: Pick<DisplayTransaction, 'status' | 'date'>): string {
  if (isForecast(tx)) return 'Prevista';
  return tx.status === 'pending' ? 'Pendente' : 'Em revisão';
}

/** Dica do selo "Prevista"; os demais não têm. */
export function statusBadgeTitle(tx: Pick<DisplayTransaction, 'status' | 'date'>): string | undefined {
  return isForecast(tx) ? 'Ainda não cobrada: o banco já informou esta parcela.' : undefined;
}

/** Só muda o dinheiro de lugar. Aporte e resgate que contam nos totais aparecem como saída ou receita. */
export function movesBetweenAccounts(tx: Pick<DisplayTransaction, 'isTransfer' | 'isInvestmentMovement' | 'excludedFromTotals'>): boolean {
  return tx.isTransfer && !(tx.isInvestmentMovement && !tx.excludedFromTotals);
}
