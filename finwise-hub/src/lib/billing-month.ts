/**
 * Em qual fatura uma compra no cartão entra. Espelho das regras de
 * core-finance-service/src/modules/accounts/card-cycle.ts: mantenha iguais.
 * O servidor é quem grava o `billingMonth`; aqui é só rótulo e prévia na tela.
 */

export interface CardCycle {
  closingDay: number;
  dueDay: number;
}

const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const pad = (value: number) => String(value).padStart(2, "0");

/** Último dia do mês (`month` de 1 a 12). */
const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

/** Soma meses sem deixar o dia transbordar para o mês seguinte. */
function shiftMonth(year: number, month: number, offset: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + offset;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/** Mês de competência: o do vencimento da fatura em que a compra entra. */
export function billingMonthForPurchase(purchaseDate: string, { closingDay, dueDay }: CardCycle): string {
  const [year, month, day] = purchaseDate.slice(0, 10).split("-").map(Number);
  const closesOn = Math.min(closingDay, daysInMonth(year, month));
  // Vence no mês em que fecha, ou no seguinte quando o dia não passa do de fechamento.
  const target = shiftMonth(year, month, (day < closesOn ? 0 : 1) + (dueDay > closingDay ? 0 : 1));
  return `${target.year}-${pad(target.month)}-01`;
}

/** Vencimento da fatura do mês de competência. */
export function dueDateForBillingMonth(billingMonth: string, { dueDay }: CardCycle): string {
  const [year, month] = billingMonth.split("-").map(Number);
  const due = { year, month };
  return `${due.year}-${pad(due.month)}-${pad(Math.min(dueDay, daysInMonth(due.year, due.month)))}`;
}

/** O dia informado pela pessoa vale sobre o das datas do banco, campo a campo; sem os dois, não há ciclo. */
export function effectiveCycle(account: {
  closingDay?: number | null;
  dueDay?: number | null;
  closeDate?: string | null;
  dueDate?: string | null;
}): CardCycle | null {
  const closingDay = account.closingDay ?? dayOfDate(account.closeDate);
  const dueDay = account.dueDay ?? dayOfDate(account.dueDate);
  return closingDay && dueDay ? { closingDay, dueDay } : null;
}

/** Dia do mês de uma data da API, lido do texto para o fuso não mudar o dia. */
export function dayOfDate(date: string | null | undefined): number | null {
  return date ? Number(date.slice(8, 10)) : null;
}

/** "2026-12-01" -> "dezembro/2026". */
export function billingMonthLabel(billingMonth: string): string {
  const [year, month] = billingMonth.split("-").map(Number);
  return `${MONTH_NAMES[month - 1]}/${year}`;
}

/** "2026-12-01" -> "dez/2026", para selos. */
export function billingMonthShortLabel(billingMonth: string): string {
  const [year, month] = billingMonth.split("-").map(Number);
  return `${MONTH_NAMES[month - 1].slice(0, 3)}/${year}`;
}

/** Meses oferecidos no ajuste manual: o atual e dois para cada lado (`value` = `AAAA-MM`). */
export function billingMonthOptions(current: string): Array<{ value: string; label: string }> {
  const [year, month] = current.split("-").map(Number);
  return [-2, -1, 0, 1, 2].map((offset) => {
    const target = shiftMonth(year, month, offset);
    const value = `${target.year}-${pad(target.month)}`;
    return { value, label: billingMonthLabel(value) };
  });
}

/** Prévia para uma compra ainda não salva; `null` sem ciclo ou com a data incompleta. */
export function previewBilling(cycle: CardCycle | null, purchaseDate: string) {
  if (!cycle || !/^\d{4}-\d{2}-\d{2}/.test(purchaseDate)) return null;
  const billingMonth = billingMonthForPurchase(purchaseDate, cycle);
  return { billingMonth, dueDate: dueDateForBillingMonth(billingMonth, cycle) };
}
