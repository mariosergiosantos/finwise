/**
 * Regra do ciclo da fatura. Datas são texto `AAAA-MM-DD`; o mês de competência (billingMonth) é o dia 1º do
 * mês em que a fatura VENCE (`AAAA-MM-01`).
 */

export interface CardCycle {
  closingDay: number;
  dueDay: number;
}

/** Ciclo como está na conta: o informado pela pessoa e as datas que o banco envia. */
export interface CardCycleSource {
  closingDay?: number | null;
  dueDay?: number | null;
  closeDate?: Date | null;
  dueDate?: Date | null;
}

export interface BillingMonthInput {
  purchaseDate: string;
  cycle: CardCycle | null;
  /** Vencimento da fatura vinculada à transação. */
  billDueDate?: string | null;
  /** Data de vencimento gravada na transação. */
  billingDate?: string | null;
  source?: string | null;
}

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

function shiftMonth(date: string, delta: number): string {
  const { year, month } = addMonths(Number(date.slice(0, 4)), Number(date.slice(5, 7)), delta);
  return `${year}-${pad(month)}-01`;
}

/**
 * Compra antes do dia de fechamento entra na fatura que fecha neste mês; no dia do fechamento ou depois, na do
 * mês seguinte. Dia que o mês não tem (31 em fevereiro) vale o último dia do mês.
 */
export function closingMonthForPurchase(purchaseDate: string, closingDay: number): string {
  const year = Number(purchaseDate.slice(0, 4));
  const month = Number(purchaseDate.slice(5, 7));
  const day = Number(purchaseDate.slice(8, 10));

  return shiftMonth(purchaseDate, day < Math.min(closingDay, daysInMonth(year, month)) ? 0 : 1);
}

/** Mês de competência de uma compra: o do vencimento da fatura em que ela entra. */
export function billingMonthForPurchase(purchaseDate: string, cycle: CardCycle): string {
  return shiftMonth(closingMonthForPurchase(purchaseDate, cycle.closingDay), dueMonthOffset(cycle));
}

/**
 * Fronteira que valia antes: a compra no próprio dia do fechamento ficava na fatura do mês. Só serve para
 * reconhecer, no recálculo, um vencimento que a regra antiga calculou.
 */
export function legacyBillingMonthForPurchase(purchaseDate: string, cycle: CardCycle): string {
  const { closingDay } = cycle;
  const year = Number(purchaseDate.slice(0, 4));
  const month = Number(purchaseDate.slice(5, 7));
  const day = Number(purchaseDate.slice(8, 10));

  const closes = day <= Math.min(closingDay, daysInMonth(year, month)) ? 0 : 1;
  return shiftMonth(purchaseDate, closes + dueMonthOffset(cycle));
}

/** O vencimento cai no mês seguinte ao do fechamento quando o dia dele não passa do dia de fechamento. */
function dueMonthOffset({ closingDay, dueDay }: CardCycle): number {
  return dueDay > closingDay ? 0 : 1;
}

export function billingMonthFromDueDate(dueDate: string): string {
  return shiftMonth(dueDate, 0);
}

export function dueDateForBillingMonth(billingMonth: string, cycle: CardCycle): string {
  const due = shiftMonth(billingMonth, 0);
  const day = Math.min(cycle.dueDay, daysInMonth(Number(due.slice(0, 4)), Number(due.slice(5, 7))));

  return `${due.slice(0, 8)}${pad(day)}`;
}

/** Mês da parcela `number` (a partir de 1), contado do mês da primeira: não depende do dia, então não pula mês. */
export function installmentBillingMonth(firstBillingMonth: string, number: number): string {
  return shiftMonth(firstBillingMonth, number - 1);
}

/** O dia informado pela pessoa vale mais que o da data enviada pelo banco. Sem os dois dias, não há ciclo. */
export function effectiveCycle(account: CardCycleSource): CardCycle | null {
  const closingDay = account.closingDay ?? account.closeDate?.getUTCDate();
  const dueDay = account.dueDay ?? account.dueDate?.getUTCDate();

  return closingDay && dueDay ? { closingDay, dueDay } : null;
}

/**
 * Mês de competência de uma transação de cartão, ou null sem ciclo. Prioridade: fatura vinculada, data de
 * vencimento informada, data da compra.
 *
 * A data informada não conta em linha do Open Finance (o banco a preenche de formas diferentes) nem quando não
 * vem depois do dia da compra (igual é o padrão dos formulários, anterior não é vencimento dela).
 */
export function resolveBillingMonth(input: BillingMonthInput): string | null {
  const { purchaseDate, cycle, billDueDate, billingDate, source } = input;
  if (!cycle) return null;
  if (billDueDate) return billingMonthFromDueDate(billDueDate);

  if (billingDate && billingDate.slice(0, 10) > purchaseDate.slice(0, 10) && source !== 'open_finance') {
    return billingMonthFromDueDate(billingDate);
  }

  return billingMonthForPurchase(purchaseDate, cycle);
}

/** Vencimento (`AAAA-MM-DD`) da fatura que recebe uma compra num cartão com ciclo fixo. */
export function invoiceDueDate(purchaseDate: string, closingDay: number, dueDay: number): string {
  const cycle = { closingDay, dueDay };
  return dueDateForBillingMonth(billingMonthForPurchase(purchaseDate, cycle), cycle);
}
