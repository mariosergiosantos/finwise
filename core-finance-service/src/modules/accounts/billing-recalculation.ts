import type { Prisma } from '@prisma/client';
import { cardBilling, installmentBilling, type CardBilling } from './card-billing';
import {
  billingMonthFromDueDate,
  dueDateForBillingMonth,
  legacyBillingMonthForPurchase,
  type CardCycle,
} from './card-cycle';

/** Uma transação do cartão, com o que o recálculo precisa saber dela. */
export interface RecalculationRow {
  id: string;
  source: string;
  externalId: string | null;
  transactionDate: Date;
  billingDate: Date;
  billingMonth: Date | null;
  /** Mês escolhido pela pessoa: o recálculo acompanha o vencimento, mas não muda o mês. */
  billingMonthLockedAt?: Date | null;
  /** Vencimento da fatura do banco vinculada. */
  billDueDate: Date | null;
  installmentNumber: number | null;
  /** Primeira ocorrência da regra, quando a linha é uma parcela lançada pelo app. */
  installmentStartDate: Date | null;
}

export interface BillingChange {
  id: string;
  from: { billingDate: Date; billingMonth: Date | null };
  to: CardBilling;
  locked: boolean;
}

const day = (date: Date): string => date.toISOString().slice(0, 10);

/** O vencimento foi calculado pelo app (e não informado por quem lançou ou pelo arquivo)? */
function isDerived(row: RecalculationRow, previous: CardCycle | null): boolean {
  const purchaseDay = day(row.transactionDate);
  const billingDay = day(row.billingDate);
  if (billingDay === purchaseDay) return true;
  if (!previous) return false;

  const candidates = [
    cardBilling(previous, { purchaseDate: purchaseDay }).billingDate,
    new Date(dueDateForBillingMonth(legacyBillingMonthForPurchase(purchaseDay, previous), previous)),
  ];
  if (row.installmentNumber !== null && row.installmentStartDate) {
    candidates.push(installmentBilling(previous, row.installmentStartDate, row.transactionDate, row.installmentNumber).billingDate);
  }
  return candidates.some((candidate) => day(candidate) === billingDay);
}

function recalculate(row: RecalculationRow, previous: CardCycle | null, cycle: CardCycle | null): CardBilling {
  const purchaseDate = day(row.transactionDate);
  const billDueDate = row.billDueDate ? day(row.billDueDate) : undefined;
  const current = cycle ?? undefined;

  // Linha do banco (inclusive a de um banco desconectado): o `billingDate` e o do banco, fica como esta e nao
  // define o mes.
  if (row.source === 'open_finance' || row.externalId !== null) {
    return { billingDate: row.billingDate, billingMonth: cardBilling(current, { purchaseDate, billDueDate }).billingMonth };
  }

  // A conciliacao grava o mes do vencimento da fatura, mesmo que coincida com o dia da compra.
  if (row.source === 'statement') {
    const month = cycle ? billingMonthFromDueDate(billDueDate ?? day(row.billingDate)) : null;
    return { billingDate: row.billingDate, billingMonth: month ? new Date(month) : null };
  }

  if (!isDerived(row, previous)) {
    return cardBilling(current, { purchaseDate, billingDate: day(row.billingDate), billDueDate });
  }
  return row.installmentNumber !== null && row.installmentStartDate && !billDueDate
    ? installmentBilling(current, row.installmentStartDate, row.transactionDate, row.installmentNumber)
    : cardBilling(current, { purchaseDate, billDueDate });
}

/** Vencimento e mês que o app calcularia para a linha, sem o ajuste da pessoa. */
export function automaticBilling(row: RecalculationRow, cycle: CardCycle | null): CardBilling {
  return recalculate(row, cycle, cycle);
}

/** O que muda ao trocar o ciclo do cartão de `previous` para `cycle`. Só devolve as linhas que mudam. */
export function planCardRecalculation(input: {
  previous: CardCycle | null;
  cycle: CardCycle | null;
  rows: RecalculationRow[];
}): BillingChange[] {
  return input.rows.flatMap((row) => {
    const computed = recalculate(row, input.previous, input.cycle);
    const locked = Boolean(row.billingMonthLockedAt);
    // O vencimento segue o ciclo mesmo na linha marcada: e dele que o "Automatico" parte depois.
    const to = locked ? { billingDate: computed.billingDate, billingMonth: row.billingMonth } : computed;
    const unchanged = day(to.billingDate) === day(row.billingDate)
      && (to.billingMonth ? day(to.billingMonth) : null) === (row.billingMonth ? day(row.billingMonth) : null);
    return unchanged ? [] : [{ id: row.id, from: { billingDate: row.billingDate, billingMonth: row.billingMonth }, to, locked }];
  });
}

export async function loadRecalculationRows(
  db: Prisma.TransactionClient,
  userId: string,
  accountId: string,
): Promise<RecalculationRow[]> {
  const rows = await db.transaction.findMany({
    where: { userId, accountId },
    select: {
      id: true,
      source: true,
      externalId: true,
      transactionDate: true,
      billingDate: true,
      billingMonth: true,
      billingMonthLockedAt: true,
      installmentNumber: true,
      bill: { select: { dueDate: true } },
      recurring: { select: { startDate: true, totalInstallments: true } },
    },
  });

  return rows.map(({ bill, recurring, ...row }) => ({
    ...row,
    billDueDate: bill?.dueDate ?? null,
    installmentStartDate: recurring?.totalInstallments ? recurring.startDate : null,
  }));
}

/** Grava o plano. Linhas com o mesmo destino vao numa escrita so; na marcada, so o vencimento. */
async function writeChanges(db: Prisma.TransactionClient, userId: string, accountId: string, changes: BillingChange[]): Promise<void> {
  const groups = new Map<string, { data: CardBilling; locked: boolean; ids: string[] }>();
  for (const { id, to, locked } of changes) {
    const key = `${locked}|${day(to.billingDate)}|${!locked && to.billingMonth ? day(to.billingMonth) : ''}`;
    const group = groups.get(key) ?? { data: to, locked, ids: [] };
    group.ids.push(id);
    groups.set(key, group);
  }

  for (const { data, locked, ids } of groups.values()) {
    await db.transaction.updateMany({
      // A condicao vale na hora de gravar: a pessoa pode ter ajustado a linha depois da leitura.
      where: { id: { in: ids }, userId, accountId, billingMonthLockedAt: locked ? { not: null } : null },
      data: locked ? { billingDate: data.billingDate } : data,
    });
  }
}

/** A conta deixou de ser cartao: o ajuste era da fatura, e sem o campo na tela nao haveria como desfaze-lo. */
export async function releaseBillingLocks(db: Prisma.TransactionClient, userId: string, accountId: string): Promise<void> {
  await db.transaction.updateMany({
    where: { userId, accountId, billingMonthLockedAt: { not: null } },
    data: { billingMonthLockedAt: null },
  });
}

/** Atualiza o historico de um cartao depois de o ciclo mudar. Chame dentro da mesma transacao da mudanca. */
export async function recalculateCardBilling(
  db: Prisma.TransactionClient,
  card: { userId: string; accountId: string; previous: CardCycle | null; cycle: CardCycle | null },
): Promise<number> {
  const rows = await loadRecalculationRows(db, card.userId, card.accountId);
  const changes = planCardRecalculation({ previous: card.previous, cycle: card.cycle, rows });
  await writeChanges(db, card.userId, card.accountId, changes);
  return changes.length;
}
