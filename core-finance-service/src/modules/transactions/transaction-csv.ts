import { buildCsv, csvText, formatDecimalPtBr } from '../../lib/csv';

export type ExportableTransaction = {
  description: string;
  amount: number;
  type: 'income' | 'expense';
  status: 'pending' | 'confirmed' | 'review';
  transactionDate: Date;
  billingDate: Date;
  billingMonth?: Date | null;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  transferGroupId: string | null;
  goalContributionId?: string | null;
  investmentMovementId?: string | null;
  category: { name: string } | null;
  subCategory: { name: string } | null;
  account: { name: string } | null;
};

export const TRANSACTIONS_CSV_HEADER = [
  'Data',
  'Competência',
  'Descrição',
  'Categoria',
  'Subcategoria',
  'Conta',
  'Tipo',
  'Valor',
  'Status',
  'Parcela',
  'Mês da fatura',
] as const;

const STATUS_LABEL: Record<ExportableTransaction['status'], string> = {
  confirmed: 'Confirmada',
  pending: 'Pendente',
  review: 'Em revisão',
};

// Colunas de data sao DATE no banco (meia-noite UTC): ler em UTC evita o dia anterior em fuso negativo.
function formatDate(value: Date): string {
  const day = String(value.getUTCDate()).padStart(2, '0');
  const month = String(value.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${value.getUTCFullYear()}`;
}

function formatMonth(value: Date | null | undefined): string {
  return value ? formatDate(value).slice(3) : '';
}

function typeLabel(transaction: ExportableTransaction): string {
  if (transaction.goalContributionId) return 'Aporte em meta';
  if (transaction.investmentMovementId) return transaction.type === 'expense' ? 'Aporte em investimento' : 'Resgate de investimento';
  if (transaction.transferGroupId) return 'Transferência';
  return transaction.type === 'income' ? 'Receita' : 'Despesa';
}

/** Despesa sai negativa e receita positiva: a planilha soma direto e o saldo bate. */
function signedAmount(transaction: ExportableTransaction): number {
  return transaction.type === 'expense' ? -Math.abs(transaction.amount) : Math.abs(transaction.amount);
}

export function buildTransactionsCsv(transactions: readonly ExportableTransaction[]): string {
  const rows = transactions.map((transaction) => [
    formatDate(transaction.transactionDate),
    formatDate(transaction.billingDate),
    csvText(transaction.description),
    csvText(transaction.category?.name),
    csvText(transaction.subCategory?.name),
    csvText(transaction.account?.name),
    typeLabel(transaction),
    formatDecimalPtBr(signedAmount(transaction)),
    STATUS_LABEL[transaction.status],
    transaction.installmentNumber && transaction.installmentsTotal
      ? `${transaction.installmentNumber}/${transaction.installmentsTotal}`
      : '',
    formatMonth(transaction.billingMonth),
  ]);

  return buildCsv(TRANSACTIONS_CSV_HEADER, rows);
}
