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

/** Periodo de varios meses: do 1o dia do mes inicial ao ultimo instante do mes final (os dois inclusos). */
export function monthSpanFilter(year: number, month: number, endYear: number, endMonth: number): { gte: Date; lte: Date } {
  return {
    gte: new Date(Date.UTC(year, month - 1, 1)),
    lte: new Date(Date.UTC(endYear, endMonth, 0, 23, 59, 59, 999)),
  };
}

/**
 * Faixa de datas dos filtros de listagem: o periodo de varios meses (quando ha mes e ano de fim), o mes ou o ano.
 * Listagem, resumo, exportacao e total da fatura leem a mesma faixa.
 */
export function listRangeFilter(filters: {
  year?: number;
  month?: number;
  end_year?: number;
  end_month?: number;
}): { gte: Date; lte: Date } | undefined {
  const { year, month, end_year, end_month } = filters;
  if (year && month && end_year && end_month) return monthSpanFilter(year, month, end_year, end_month);
  return monthRangeFilter(year, month);
}

/**
 * Mes pela fatura: a fatura que o banco vinculou a transacao (vencimento no mes), que e o que fecha com o total
 * do banco. Sem fatura vinculada (conta manual, lancamento ainda sem fatura), vale o mes de cobranca informado.
 * Linha com o mes ajustado a mao vale pelo mes escolhido.
 */
export function invoiceMonthWhere(range: { gte: Date; lte: Date }): Prisma.TransactionWhereInput {
  return {
    OR: [
      { billingMonthLockedAt: null, bill: { dueDate: range } },
      { billingMonthLockedAt: null, billId: null, billingDate: range },
      { billingMonthLockedAt: { not: null }, billingMonth: range },
    ],
  };
}

/** Data que diz em que fatura a linha esta: o vencimento gravado ou, com ajuste manual, o mes escolhido. */
export function statementDate(row: { billingDate: Date; billingMonth?: Date | null; billingMonthLockedAt?: Date | null }): Date {
  return row.billingMonthLockedAt && row.billingMonth ? row.billingMonth : row.billingDate;
}
