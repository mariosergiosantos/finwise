import { prisma } from '../../lib/prisma';
import { calendarDateTimeToDate } from '../../lib/calendar-date-time';
import {
  billingMonthForPurchase,
  dueDateForBillingMonth,
  effectiveCycle,
  installmentBillingMonth,
  resolveBillingMonth,
  type CardCycle,
} from './card-cycle';

/** O que se grava na transação: a data de vencimento e o mês de competência (null sem ciclo). */
export interface CardBilling {
  billingDate: Date;
  billingMonth: Date | null;
}

export interface CardBillingInput {
  /** `AAAA-MM-DD`, com ou sem hora. */
  purchaseDate: string;
  /** Vencimento informado por quem lançou. */
  billingDate?: string | null;
  /** Vencimento da fatura do banco vinculada à transação. */
  billDueDate?: string | null;
}

/** Ciclo de cada cartão da pessoa entre as contas pedidas, numa consulta só. Conta sem ciclo fica de fora. */
export async function loadCardCycles(userId: string, accountIds: Array<string | null | undefined>): Promise<Map<string, CardCycle>> {
  const ids = [...new Set(accountIds.filter((id): id is string => Boolean(id)))];
  const cycles = new Map<string, CardCycle>();
  if (ids.length === 0) return cycles;

  const accounts = await prisma.account.findMany({
    where: { id: { in: ids }, userId },
    select: { id: true, type: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true },
  });
  for (const account of accounts) {
    const cycle = account.type === 'credit_card' ? effectiveCycle(account) : null;
    if (cycle) cycles.set(account.id, cycle);
  }
  return cycles;
}

/**
 * Sem ciclo, o vencimento é o informado ou o próprio dia da compra. Com ciclo, um vencimento igual ao dia da
 * compra é o padrão dos formulários e não um vencimento: grava-se o calculado.
 */
export function cardBilling(cycle: CardCycle | undefined, input: CardBillingInput): CardBilling {
  const purchaseDay = input.purchaseDate.slice(0, 10);
  const informed = input.billingDate?.slice(0, 10);
  const month = cycle ? resolveBillingMonth({ ...input, cycle }) : null;
  if (!cycle || !month) return { billingDate: calendarDateTimeToDate(informed ?? purchaseDay), billingMonth: null };

  const dueDate = informed && informed !== purchaseDay ? informed : dueDateForBillingMonth(month, cycle);
  return { billingDate: calendarDateTimeToDate(dueDate), billingMonth: calendarDateTimeToDate(month) };
}

/**
 * Parcela `number` de uma compra: conta a partir do mês da primeira, para um dia curto (fevereiro) não juntar
 * nem pular faturas.
 */
export function installmentBilling(cycle: CardCycle | undefined, firstPurchaseDate: Date, date: Date, number: number): CardBilling {
  if (!cycle) return { billingDate: date, billingMonth: null };

  const first = billingMonthForPurchase(firstPurchaseDate.toISOString().slice(0, 10), cycle);
  const month = installmentBillingMonth(first, number);
  return { billingDate: calendarDateTimeToDate(dueDateForBillingMonth(month, cycle)), billingMonth: calendarDateTimeToDate(month) };
}
