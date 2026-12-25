import { parseInstallment } from '../reconciliation/statement-reader';

/**
 * Dia em que a parcela cai no app quando o arquivo so traz a data da compra original: o fechamento da fatura,
 * como o Open Finance grava (a Pluggy data a parcela por volta do dia 24 do mes anterior ao vencimento).
 */
export const PARCEL_DAY = 24;

export interface ImportedInstallment {
  /** YYYY-MM-DD */
  transactionDate: string;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  /** Data da compra original, só quando a parcela foi movida para o mês da fatura. */
  purchaseDate?: string;
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

/** Mes (ano e 1-12) anterior ao mes de uma data YYYY-MM-DD. */
function monthBefore(ymd: string): { year: number; month: number } {
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(5, 7));
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

/** Data da parcela na fatura que vence no mes de `billingDate` (YYYY-MM-DD): dia 24 do mes anterior. */
export function installmentDateForBilling(billingDate: string): string {
  const before = monthBefore(billingDate);
  return `${before.year}-${pad(before.month)}-${pad(PARCEL_DAY)}`;
}

/**
 * Linha de fatura importada: parcela de compra antiga chega com a data da compra original, mas no app a parcela
 * fica no mes da fatura (mes de fechamento, igual ao Open Finance e a conciliacao). So a partir da segunda
 * parcela: a primeira e a propria compra e mantem a data real. Parcela que ja esta no mes de fechamento nao muda,
 * entao reaplicar o resultado devolve o mesmo. Sem `billingDate` (nao e fatura) nada e interpretado.
 */
export function resolveImportedInstallment(
  description: string,
  transactionDate: string,
  billingDate: string | undefined,
): ImportedInstallment {
  const unchanged: ImportedInstallment = { transactionDate, installmentNumber: null, installmentsTotal: null };
  if (!billingDate) return unchanged;

  const installment = parseInstallment(description);
  if (!installment) return unchanged;

  const numbers = { installmentNumber: installment.number, installmentsTotal: installment.total };
  if (installment.number < 2) return { transactionDate, ...numbers };

  const before = monthBefore(billingDate);
  const alreadyInClosingMonth = transactionDate.slice(0, 7) === `${before.year}-${pad(before.month)}`;
  if (alreadyInClosingMonth) return { transactionDate, ...numbers };
  return { transactionDate: installmentDateForBilling(billingDate), ...numbers, purchaseDate: transactionDate };
}
