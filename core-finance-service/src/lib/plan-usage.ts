import { prisma } from './prisma';

/**
 * Contagens que os limites do plano usam. Ficam num lugar so: o bloqueio ao criar e o medidor de
 * uso (GET /usage) precisam concordar, senao a tela diz "49 de 50" e a API recusa.
 */

/** Primeiro instante do mes corrente (fuso do servidor, o mesmo do limite de transacoes). */
export function startOfCurrentMonth(now = new Date()): Date {
  const start = new Date(now);
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  return start;
}

/** Ano e mes (1-12) de uma data `YYYY-MM-DD` (ou ISO), sem passar por fuso. */
export function yearMonthOfDate(date: string): YearMonth {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export type YearMonth = { year: number; month: number };

export function currentYearMonth(now = new Date()): YearMonth {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

/**
 * Transacoes que a pessoa lancou em um mes, pela DATA DA TRANSACAO (nao pela de criacao): cada mes
 * tem a sua cota. Antes contava por `createdAt`, entao a primeira sincronizacao do Open Finance
 * (ate 12 meses de historico gravados de uma vez) estourava a cota do mes e, ao fim do teste, a
 * pessoa no Gratuito nao conseguia lancar nada. So conta `manual` sem `externalId` (o que veio do
 * banco ou da conciliacao nao e lancamento da pessoa, nem depois de desconectar o banco). Transferencia nao conta: nao e gasto nem receita.
 */
export function countTransactionsInMonth(userId: string, { year, month }: YearMonth): Promise<number> {
  return prisma.transaction.count({
    where: {
      userId,
      source: 'manual',
      // Historico de um banco desconectado com "manter dados" vira `manual` (para poder editar e
      // apagar), mas guarda o externalId do provedor: nao e lancamento da pessoa (IMP-06).
      externalId: null,
      transactionDate: { gte: new Date(Date.UTC(year, month - 1, 1)), lt: new Date(Date.UTC(year, month, 1)) },
      transferGroupId: null,
      // O ajuste de saldo nao e lancamento da pessoa. `not` sozinho tiraria tambem as linhas sem
      // motivo (NULL, a maioria), por isso o OR explicito.
      OR: [{ exclusionReason: null }, { exclusionReason: { not: 'balance_adjustment' } }],
    },
  });
}

/**
 * A mesma regra de `countTransactionsInMonth` para uma linha ja carregada: diz se ela ocupa a cota
 * do mes dela. Usada ao editar (mudar a data de mes move a linha de uma cota para outra).
 */
export function countsTowardMonthlyQuota(tx: {
  source: string;
  transferGroupId: string | null;
  exclusionReason: string | null;
  externalId: string | null;
}): boolean {
  return (
    tx.source === 'manual' &&
    tx.externalId === null &&
    tx.transferGroupId === null &&
    tx.exclusionReason !== 'balance_adjustment'
  );
}

/** Transacoes lancadas no mes corrente: o que o medidor de uso mostra. */
export function countMonthlyTransactions(userId: string): Promise<number> {
  return countTransactionsInMonth(userId, currentYearMonth());
}

export function countActiveAccounts(userId: string): Promise<number> {
  return prisma.account.count({ where: { userId, archivedAt: null } });
}

export function countActiveGoals(userId: string): Promise<number> {
  return prisma.goal.count({ where: { userId, status: 'active' } });
}
