function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Soma meses a (ano, mes 1-12), devolvendo o par normalizado. */
function addMonths(year: number, month: number, delta: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/**
 * Vencimento (AAAA-MM-DD) da fatura que recebe uma compra num cartao com ciclo fixo.
 *
 * - Compra ate o dia de fechamento (inclusive) entra na fatura que fecha neste mes; depois, na do mes seguinte.
 * - O vencimento e no mes do fechamento quando o dia de vencimento vem depois do de fechamento; senao,
 *   no mes seguinte (ex.: fecha dia 25, vence dia 5).
 * - Dia que o mes nao tem (31 em fevereiro) vale o ultimo dia do mes.
 */
export function invoiceDueDate(purchaseDate: string, closingDay: number, dueDay: number): string {
  const year = Number(purchaseDate.slice(0, 4));
  const month = Number(purchaseDate.slice(5, 7));
  const day = Number(purchaseDate.slice(8, 10));

  const effectiveClosing = Math.min(closingDay, daysInMonth(year, month));
  const closing = day <= effectiveClosing ? { year, month } : addMonths(year, month, 1);
  const due = dueDay > closingDay ? closing : addMonths(closing.year, closing.month, 1);

  return `${due.year}-${pad(due.month)}-${pad(Math.min(dueDay, daysInMonth(due.year, due.month)))}`;
}
