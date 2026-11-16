/**
 * Visao do cartao de credito, separada do saldo de contas: cartao e divida, nao dinheiro em conta.
 *
 * O Open Finance so informa a fatura quando ela fecha (Pluggy: "for the current open bill, they
 * don't return that information until its closed"). Por isso a fatura em aberto e uma ESTIMATIVA
 * feita com as compras do ciclo: cada compra chega com `billingDate` no mes da fatura
 * (`billForecastDate`). Limite utilizado = creditLimit - availableCreditLimit (nao ha campo proprio).
 */

export type CardTransactionRow = {
  accountId: string | null;
  type: string;
  amount: number | string | { toString(): string };
  description: string;
  excludedFromTotals: boolean;
  billingDate: Date;
};

export type CardBillRow = {
  accountId: string;
  dueDate: Date;
  totalAmount: number | string | { toString(): string };
};

export type CardAccount = {
  id: string;
  source: string;
  creditLimit: number | null;
  availableCreditLimit: number | null;
};

export interface CreditCardOverview {
  accountId: string;
  connected: boolean;
  creditLimit: number | null;
  availableCreditLimit: number | null;
  usedLimit: number;
  /** Total em aberto no cartao (divida), sempre >= 0. */
  outstanding: number;
  lastClosedBill: { dueDate: string; totalAmount: number } | null;
  openBill: { month: string; estimatedAmount: number; partial: true } | null;
}

// Os bancos mandam o pagamento da fatura com descricoes variadas ("Pagamento recebido",
// "PAGAMENTO COM SALDO", "Pagamentos Validos Normais") e nem sempre fora dos totais.
const BILL_PAYMENT_PATTERN = /pagamento/i;

const toCents = (value: CardTransactionRow['amount']): number => Math.round(Number(value) * 100);
const fromCents = (cents: number): number => cents / 100;
const monthKey = (date: Date): string => date.toISOString().slice(0, 7);
const dayKey = (date: Date): string => date.toISOString().slice(0, 10);

/** Entrada no cartao que quita fatura: nao e estorno e nao pode abater a fatura em aberto. */
export function isCardBillPayment(transaction: CardTransactionRow): boolean {
  if (transaction.type !== 'income') return false;
  return transaction.excludedFromTotals || BILL_PAYMENT_PATTERN.test(transaction.description);
}

/** Mes (YYYY-MM) da fatura ainda aberta: o seguinte ao vencimento da ultima fechada. */
export function openBillMonth(lastClosedDueDate: Date | null, now: Date): string {
  if (!lastClosedDueDate) return monthKey(now);
  const next = new Date(Date.UTC(lastClosedDueDate.getUTCFullYear(), lastClosedDueDate.getUTCMonth() + 1, 1));
  return monthKey(next);
}

function estimateOpenBill(month: string, transactions: CardTransactionRow[]): number {
  let cents = 0;
  for (const transaction of transactions) {
    if (monthKey(transaction.billingDate) !== month) continue;
    if (transaction.excludedFromTotals || isCardBillPayment(transaction)) continue;
    cents += transaction.type === 'expense' ? toCents(transaction.amount) : -toCents(transaction.amount);
  }
  // Estorno maior que as compras do ciclo nao vira "fatura negativa": a estimativa e parcial.
  return fromCents(Math.max(0, cents));
}

/**
 * @param balance saldo da conta ja resolvido (`resolveAccountBalance`): negativo quando ha divida.
 * @param bills faturas fechadas deste cartao, da mais recente para a mais antiga.
 */
export function buildCreditCardOverview(
  account: CardAccount,
  balance: number,
  bills: CardBillRow[],
  transactions: CardTransactionRow[],
  now: Date,
): CreditCardOverview {
  const connected = account.source === 'open_finance';
  const outstanding = fromCents(Math.max(0, -Math.round(balance * 100)));
  const hasBankLimit = account.creditLimit !== null && account.availableCreditLimit !== null;
  const usedLimit = hasBankLimit
    ? fromCents(Math.max(0, Math.round((account.creditLimit as number) * 100) - Math.round((account.availableCreditLimit as number) * 100)))
    : outstanding;

  const base = {
    accountId: account.id,
    connected,
    creditLimit: account.creditLimit,
    availableCreditLimit: account.availableCreditLimit,
    usedLimit,
    outstanding,
  };

  // Cartao manual nao tem limite nem fatura vindos do banco (decisao de escopo: so conectados).
  if (!connected) return { ...base, lastClosedBill: null, openBill: null };

  const [latest] = bills;
  const month = openBillMonth(latest?.dueDate ?? null, now);

  return {
    ...base,
    lastClosedBill: latest ? { dueDate: dayKey(latest.dueDate), totalAmount: Number(latest.totalAmount) } : null,
    openBill: { month, estimatedAmount: estimateOpenBill(month, transactions), partial: true },
  };
}

/** Intervalo [inicio, fim) de datas que cobre os meses informados, para uma unica consulta. */
export function monthsRange(months: string[]): { gte: Date; lt: Date } | null {
  if (months.length === 0) return null;
  const sorted = [...months].sort();
  const [startYear, startMonth] = sorted[0].split('-').map(Number);
  const [endYear, endMonth] = sorted[sorted.length - 1].split('-').map(Number);
  return {
    gte: new Date(Date.UTC(startYear, startMonth - 1, 1)),
    lt: new Date(Date.UTC(endYear, endMonth, 1)),
  };
}
