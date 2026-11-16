import type { Prisma } from '@prisma/client';

export function monthRangeFilter(year?: number, month?: number): { gte: Date; lte: Date } | undefined {
  if (year && month) {
    return { gte: new Date(Date.UTC(year, month - 1, 1)), lte: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)) };
  }
  if (year) {
    return { gte: new Date(Date.UTC(year, 0, 1)), lte: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)) };
  }
  return undefined;
}

/**
 * Mes pela fatura: a fatura que o banco vinculou a transacao (vencimento no mes), que e o que fecha com o total
 * do banco. Sem fatura vinculada (conta manual, lancamento ainda sem fatura), vale o mes de cobranca informado.
 */
export function invoiceMonthWhere(range: { gte: Date; lte: Date }): Prisma.TransactionWhereInput {
  return { OR: [{ bill: { dueDate: range } }, { billId: null, billingDate: range }] };
}
