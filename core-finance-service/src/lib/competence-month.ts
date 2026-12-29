import type { Prisma } from '@prisma/client';

/**
 * Mês de competência de uma transação: o da fatura (`billingMonth`) quando ela tem um; senão, o da compra
 * (`transactionDate`). É o mês que orçamentos, resumos e listas usam.
 */

/** Faixa de meses inteiros: do dia 1º até o último instante do mês (`lte`) ou o dia 1º seguinte (`lt`). */
export type MonthsRange = { gte: Date; lte?: Date; lt?: Date };

function startsMonth(date: Date): boolean {
  return date.getTime() === Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
}

/**
 * `billingMonth` guarda sempre o dia 1º: uma faixa que começa ou termina no meio do mês pegaria o mês inteiro
 * ou nada dele, então é recusada.
 */
function assertWholeMonths({ gte, lte, lt }: MonthsRange): void {
  const end = lt ?? (lte && new Date(lte.getTime() + 1));
  if (!end || !startsMonth(gte) || !startsMonth(end) || end <= gte) {
    throw new Error('O filtro de competência aceita só faixas de meses inteiros.');
  }
}

/** Condição do mês de competência. Para juntar a um `where` que já existe, use `andCompetence`. */
export function competenceWhere(range: MonthsRange): Prisma.TransactionWhereInput {
  assertWholeMonths(range);
  return { OR: [{ billingMonth: range }, { billingMonth: null, transactionDate: range }] };
}

/**
 * Junta a competência por `AND`. Espalhar `competenceWhere` no `where` sobrescreveria o `OR` do escopo familiar
 * e, com ele, a restrição de usuário.
 */
export function andCompetence(where: Prisma.TransactionWhereInput, range: MonthsRange): Prisma.TransactionWhereInput {
  const and = where.AND ? ([] as Prisma.TransactionWhereInput[]).concat(where.AND) : [];
  return { ...where, AND: [...and, competenceWhere(range)] };
}

/** `AAAA-MM` do mês de competência de uma linha já carregada. */
export function competenceMonthOf(row: { billingMonth?: Date | null; transactionDate: Date }): string {
  return (row.billingMonth ?? row.transactionDate).toISOString().slice(0, 7);
}
