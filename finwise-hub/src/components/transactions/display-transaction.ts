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
  accountId?: string;
  status: 'confirmed' | 'pending' | 'review';
  connected: boolean;
  excludedFromTotals: boolean;
  /** Uma das duas pontas de uma transferência entre contas. */
  isTransfer: boolean;
  /** Texto da parcela ("3/10"), quando a transação é uma parcela. */
  installment: string | null;
  /** Sugestão da IA com baixa confiança, ainda não confirmada por você. */
  needsReview: boolean;
}
