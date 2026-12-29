import { merchantKey } from '../../lib/merchant-key';
import { isCardBillPayment } from '../accounts/credit-card-overview';
import { projectInstallments, type InstallmentInput } from '../accounts/installment-projection';
import { addDays, addMonths, dayInMonth, dayKey, daysBetween, effectiveDate, monthsFrom } from './forecast-dates';

/** Sem dia de fechamento conhecido: os bancos costumam fechar cerca de uma semana antes de vencer. */
const DEFAULT_CLOSING_GAP_DAYS = 7;
/**
 * Fatura do banco sem dia de fechamento: ela ja fechou, so nao se sabe quando. A anterior venceu ha um mes, entao
 * o que foi pago nestes ultimos dias e desta.
 */
const BILL_PAYMENT_WINDOW_DAYS = 20;
/** O debito na conta e o credito no cartao podem cair em dias diferentes. */
const SAME_PAYMENT_DAYS = 5;

export interface CardCycle {
  dueDay: number;
  closingDay: number | null;
}

export interface CardRow {
  id: string;
  type: 'income' | 'expense';
  amount: number;
  description: string;
  excludedFromTotals: boolean;
  transactionDate: Date;
  billingDate: Date;
  /** Mes de competencia gravado, calculado ou escolhido pela pessoa. */
  billingMonth: Date | null;
  billingMonthLockedAt: Date | null;
  billId: string | null;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  recurringTransactionId: string | null;
  source: string;
}

export interface CardInput {
  id: string;
  cycle: CardCycle;
  /** Faturas fechadas informadas pelo banco. */
  bills: Array<{ id: string; dueDate: Date; totalAmount: number }>;
  rows: CardRow[];
  /** Compras futuras ja conhecidas (lancamentos fixos e parcelados cadastrados no cartao). */
  scheduled: Array<{ date: string; cents: number; month: string }>;
}

/** Pagamento de fatura que saiu de uma conta. */
export interface BillPayment {
  date: string;
  cents: number;
  pairedTransactionId: string | null;
}

export interface CardInvoice {
  month: string;
  /** Quando pesa no saldo: o vencimento, ou hoje se venceu ha poucos dias e nao foi paga. */
  date: string;
  cents: number;
  /** closed: ja fechou; open: recebendo compras; future: so o que ja esta comprometido. */
  status: 'closed' | 'open' | 'future';
}

const toCents = (value: number): number => Math.round(value * 100);
const monthOfDate = (date: Date): string => dayKey(date).slice(0, 7);

/** Dia em que fecha a fatura que vence em `month`: a compra feita nele ja vai para a proxima (ver `card-cycle.ts`). */
export function closingDate(cycle: CardCycle, month: string): string {
  if (cycle.closingDay === null) return addDays(dayInMonth(month, cycle.dueDay), -DEFAULT_CLOSING_GAP_DAYS);
  return dayInMonth(cycle.dueDay > cycle.closingDay ? month : addMonths(month, -1), cycle.closingDay);
}

/** Mes de vencimento da fatura que recebe uma compra feita em `day`. */
export function invoiceMonth(cycle: CardCycle, day: string): string {
  let month = day.slice(0, 7);
  while (closingDate(cycle, month) <= day) month = addMonths(month, 1);
  return month;
}

/** Fatura que recebe compras agora. A do banco ja chegou = ja fechou, mesmo antes do dia estimado. */
export function openInvoiceMonth(card: Pick<CardInput, 'cycle' | 'bills'>, today: string): string {
  const afterLastBill = card.bills.map((bill) => addMonths(monthOfDate(bill.dueDate), 1));
  return [invoiceMonth(card.cycle, today), ...afterLastBill].sort().slice(-1)[0];
}

const isPayment = (card: CardInput, row: CardRow): boolean => isCardBillPayment({ ...row, accountId: card.id });

function creditedPayments(card: CardInput): Array<{ date: string; cents: number }> {
  return card.rows
    .filter((row) => isPayment(card, row))
    .map((row) => ({ date: dayKey(row.transactionDate), cents: toCents(row.amount) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Mes escolhido pela pessoa, que vale mais que qualquer outro; senao o automatico. */
function monthOfRow(card: CardInput, row: CardRow): string {
  return row.billingMonthLockedAt && row.billingMonth ? monthOfDate(row.billingMonth) : automaticMonthOfRow(card, row);
}

/**
 * Mes da fatura de uma compra: a fatura vinculada, o mes de competencia calculado ou o que o banco ou a importacao
 * informou. `billingDate` igual ao dia da compra quer dizer que ninguem informou; ai vale o ciclo do cartao.
 */
function automaticMonthOfRow(card: CardInput, row: CardRow): string {
  const bill = row.billId ? card.bills.find((candidate) => candidate.id === row.billId) : undefined;
  if (bill) return monthOfDate(bill.dueDate);
  if (row.billingMonth && !row.billingMonthLockedAt) return monthOfDate(row.billingMonth);
  const purchase = dayKey(row.transactionDate);
  // O mes que o banco preve (`billingDate` no Open Finance) ora e o do vencimento, ora o anterior: com ciclo, nao vale.
  if (row.source === 'open_finance' && card.cycle.closingDay !== null) return invoiceMonth(card.cycle, purchase);
  return dayKey(row.billingDate) === purchase ? invoiceMonth(card.cycle, purchase) : monthOfDate(row.billingDate);
}

/** Uma compra em 3x de R$ 1.000 tem parcelas de 333,34 e 333,33, e o CSV escreve "parcela 2 de 3": sao a mesma. */
function unifyPurchases(rows: InstallmentInput[]): InstallmentInput[] {
  const amounts = new Map<string, number[]>();
  return rows.map((row) => {
    const description = merchantKey(row.description.replace(/\b\d{1,2}\s+de\s+\d{1,2}\b/i, ' ')) || row.description;
    const key = `${description}|${row.installmentsTotal}`;
    const known = amounts.get(key) ?? [];
    const cents = toCents(Number(row.amount));
    let same = known.find((value) => Math.abs(value - cents) <= Number(row.installmentsTotal));
    if (same === undefined) {
      same = cents;
      amounts.set(key, [...known, cents]);
    }
    return { ...row, description, amount: same / 100 };
  });
}

/** Quanto de cada mes de vencimento ja se conhece: compras lancadas, estornos e parcelas que faltam. */
function knownByMonth(card: CardInput): Map<string, number> {
  const totals = new Map<string, number>();
  const add = (month: string, cents: number) => totals.set(month, (totals.get(month) ?? 0) + cents);

  const installments: InstallmentInput[] = [];
  for (const row of card.rows) {
    if (row.excludedFromTotals || isPayment(card, row)) continue;
    const month = monthOfRow(card, row);
    add(month, row.type === 'expense' ? toCents(row.amount) : -toCents(row.amount));
    // Parcela de lancamento cadastrado nao e projetada aqui: as proximas vem em `scheduled`.
    if (row.type === 'expense' && (row.installmentsTotal ?? 0) > 1 && row.recurringTransactionId === null) {
      installments.push({ ...row, accountId: card.id, month, calendarMonth: automaticMonthOfRow(card, row) });
    }
  }
  for (const { month, amount, projected } of projectInstallments(unifyPurchases(installments))) {
    if (projected) add(month, toCents(amount));
  }
  for (const purchase of card.scheduled) add(purchase.month, purchase.cents);
  return totals;
}

/**
 * Pago antes do fechamento, alem do que quitou a fatura anterior. Os pagamentos quitam primeiro a anterior; sem saber
 * o valor dela, o que veio ate o vencimento e dela.
 */
function paidInAdvance(card: CardInput, month: string, known: Map<string, number>): number {
  const previous = addMonths(month, -1);
  const from = closingDate(card.cycle, previous);
  const to = closingDate(card.cycle, month);
  const previousBill = card.bills.find((bill) => monthOfDate(bill.dueDate) === previous);
  const previousTotal = previousBill ? toCents(previousBill.totalAmount) : (known.get(previous) ?? 0);
  const previousDeadline = addDays(dayInMonth(previous, card.cycle.dueDay), SAME_PAYMENT_DAYS);

  let owed = previousTotal;
  let advance = 0;
  for (const payment of creditedPayments(card)) {
    if (payment.date < from || payment.date >= to) continue;
    if (owed > 0) owed -= payment.cents;
    else if (previousTotal > 0 || payment.date > previousDeadline) advance += payment.cents;
  }
  return advance;
}

/**
 * Pago desde o dia do fechamento. O credito no cartao costuma aparecer um ou dois dias depois do debito na conta; nesse
 * meio tempo vale o debito de valor igual ao da fatura, senao ela sairia do saldo duas vezes.
 */
function paidSince(card: CardInput, billPayments: BillPayment[], since: string, total: number): number {
  const credited = creditedPayments(card).filter((payment) => payment.date >= since).reduce((sum, payment) => sum + payment.cents, 0);
  const debited = billPayments.some((payment) => payment.date >= since && payment.cents === total);
  return debited ? Math.max(credited, total) : credited;
}

/**
 * O banco as vezes manda a fatura antes de fechar, sem as ultimas compras. As que sao do mes dela, vieram depois de
 * todas as que ela ja traz e nao estao nela ainda vao entrar no total.
 */
function missingFromBill(card: CardInput, billId: string, month: string): number {
  const listed = card.rows.filter((row) => row.billId === billId).map((row) => dayKey(row.transactionDate)).sort();
  if (listed.length === 0) return 0;
  const last = listed[listed.length - 1];
  return card.rows
    .filter((row) => row.billId === null && !row.excludedFromTotals && !isPayment(card, row))
    .filter((row) => dayKey(row.transactionDate) > last && monthOfRow(card, row) === month)
    .reduce((sum, row) => sum + (row.type === 'expense' ? toCents(row.amount) : -toCents(row.amount)), 0);
}

/** Faturas do cartao que ainda saem do saldo, de `today` a `end`, ja sem o que foi pago. */
export function cardInvoices(card: CardInput, billPayments: BillPayment[], today: string, end: string): CardInvoice[] {
  const known = knownByMonth(card);
  const openMonth = openInvoiceMonth(card, today);
  const invoices: CardInvoice[] = [];

  for (const month of monthsFrom(addMonths(today.slice(0, 7), -1), end.slice(0, 7))) {
    const bill = card.bills.find((row) => monthOfDate(row.dueDate) === month);
    const dueDate = bill ? dayKey(bill.dueDate) : dayInMonth(month, card.cycle.dueDay);
    const date = effectiveDate(dueDate, today);
    if (date === null || date > end) continue;

    const status = bill || month < openMonth ? 'closed' : month === openMonth ? 'open' : 'future';
    const total = bill ? toCents(bill.totalAmount) : (known.get(month) ?? 0);
    const closing = bill && card.cycle.closingDay === null ? addDays(dueDate, -BILL_PAYMENT_WINDOW_DAYS) : closingDate(card.cycle, month);
    // O total do banco ja vem sem o que foi pago antes de fechar.
    const advance = bill || status === 'future' ? 0 : paidInAdvance(card, month, known);
    const paid = status === 'closed' ? paidSince(card, billPayments, closing, total) : 0;
    const cents = total - advance - paid;
    if (cents <= 0) continue;
    // Ja quitada nao soma: o que ficou de fora vem na proxima.
    const missing = bill ? missingFromBill(card, bill.id, month) : 0;
    if (cents + missing > 0) invoices.push({ month, date, cents: cents + missing, status });
  }
  return invoices;
}

/**
 * Pagamentos de fatura de cartao que nao esta nesta lista (outro banco, ou sem dia de vencimento). Se algum cartao da
 * lista nunca mostrou um pagamento, eles podem ser dele: na duvida nao entram, para nao contar a fatura duas vezes.
 */
export function paymentsOfOtherCards<P extends BillPayment>(payments: P[], cards: CardInput[]): P[] {
  const credited = cards.map((card) => ({ ids: new Set(card.rows.map((row) => row.id)), payments: creditedPayments(card) }));
  if (credited.some((card) => card.payments.length === 0)) return [];
  return payments.filter((payment) => !credited.some((card) =>
    (payment.pairedTransactionId !== null && card.ids.has(payment.pairedTransactionId))
    || card.payments.some((credit) => credit.cents === payment.cents && Math.abs(daysBetween(credit.date, payment.date)) <= SAME_PAYMENT_DAYS)));
}
