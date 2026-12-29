import type { Prisma } from '@prisma/client';

export interface TransferLegShared {
  userId: string;
  amount: number;
  date: Date;
  transferGroupId: string;
  /** Aporte em meta que originou o movimento (ver GoalService.addContribution). */
  goalContributionId?: string;
  /** Aporte ou resgate de investimento que originou o movimento (ver InvestmentMovementService). */
  investmentMovementId?: string;
}

export interface TransferLegInput {
  type: 'expense' | 'income';
  accountId: string;
  description: string;
  /** A ponta conta nos totais (aporte e resgate de posicao numa conta comum), com a categoria dela. */
  counted?: { categoryId: string | null; subCategoryId: string | null };
}

/**
 * Uma ponta de movimento entre contas proprias: confirmada, fora dos totais (nao e gasto nem
 * receita), a menos que venha `counted`, e ligada as outras pontas por `transferGroupId`. Usada pela transferencia entre contas
 * e pelos aportes (meta e investimento), para todos montarem o movimento do mesmo jeito.
 */
export function transferLeg(shared: TransferLegShared, leg: TransferLegInput): Prisma.TransactionUncheckedCreateInput {
  return {
    userId: shared.userId,
    amount: shared.amount,
    status: 'confirmed',
    transactionDate: shared.date,
    billingDate: shared.date,
    excludedFromTotals: !leg.counted,
    ...(leg.counted ?? {}),
    exclusionReason: shared.goalContributionId ? 'goal_contribution' : shared.investmentMovementId ? 'investment' : 'own_transfer',
    transferGroupId: shared.transferGroupId,
    ...(shared.goalContributionId ? { goalContributionId: shared.goalContributionId } : {}),
    ...(shared.investmentMovementId ? { investmentMovementId: shared.investmentMovementId } : {}),
    type: leg.type,
    accountId: leg.accountId,
    description: leg.description,
  };
}
