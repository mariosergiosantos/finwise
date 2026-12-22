import { shortPeriodLabel } from "./period";

/**
 * Etiqueta com o mês da fatura quando a compra no cartão cai numa fatura de outro mês
 * (ex.: compra em 29/11 com fechamento dia 10 -> "Fatura de Dez/2026"). A data exibida
 * continua sendo a da compra; isto é só a nota ao lado. Devolve null quando as datas
 * estão no mesmo mês ou quando não há vencimento (conta sem ciclo/conectada).
 */
export function invoiceMonthLabel(transactionDate?: string | null, billingDate?: string | null): string | null {
  if (!transactionDate || !billingDate) return null;
  if (!/^\d{4}-\d{2}-\d{2}/.test(transactionDate) || !/^\d{4}-\d{2}-\d{2}/.test(billingDate)) return null;
  const purchase = transactionDate.slice(0, 7);
  const invoice = billingDate.slice(0, 7);
  if (purchase === invoice) return null;
  const year = Number(invoice.slice(0, 4));
  const month = Number(invoice.slice(5, 7));
  if (!year || !month) return null;
  return `Fatura de ${shortPeriodLabel({ month, year })}`;
}
