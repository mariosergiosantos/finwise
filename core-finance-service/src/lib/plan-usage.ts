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

/** Transacoes lancadas este mes. Transferencia nao conta: nao e gasto nem receita. */
export function countMonthlyTransactions(userId: string): Promise<number> {
  return prisma.transaction.count({
    where: {
      userId,
      createdAt: { gte: startOfCurrentMonth() },
      transferGroupId: null,
      // O ajuste de saldo nao e lancamento da pessoa. `not` sozinho tiraria tambem as linhas sem
      // motivo (NULL, a maioria), por isso o OR explicito.
      OR: [{ exclusionReason: null }, { exclusionReason: { not: 'balance_adjustment' } }],
    },
  });
}

export function countActiveAccounts(userId: string): Promise<number> {
  return prisma.account.count({ where: { userId, archivedAt: null } });
}

export function countActiveGoals(userId: string): Promise<number> {
  return prisma.goal.count({ where: { userId, status: 'active' } });
}
