import { selfScope } from '../../lib/data-scope';
import { countActiveAccounts, countActiveGoals, countMonthlyTransactions } from '../../lib/plan-usage';
import { todayInBrazil } from '../../lib/recurrence';
import { findEffectiveBudgets } from '../budgets/effective-budgets';

export interface PlanUsage {
  /** Transacoes lancadas este mes (transferencias nao contam). */
  transactionsThisMonth: number;
  /** Orcamentos em vigor neste mes. */
  budgetsActive: number;
  /** Contas nao arquivadas. */
  accountsActive: number;
  /** Metas ativas. */
  goalsActive: number;
}

export class UsageService {
  /**
   * Quanto da pessoa ja usa de cada recurso que o plano limita. So conta o que e dela (nao o da
   * familia): o limite tambem e aplicado por usuario. Os limites em si vem do billing e o app ja
   * os tem em `currentPlan.features`.
   */
  async get(userId: string, now = new Date()): Promise<PlanUsage> {
    // Mes corrente pelo relogio do Brasil (PLAN-02): `todayInBrazil` devolve a data-calendario em UTC.
    const today = todayInBrazil(now);
    const [transactionsThisMonth, accountsActive, goalsActive, budgets] = await Promise.all([
      countMonthlyTransactions(userId),
      countActiveAccounts(userId),
      countActiveGoals(userId),
      findEffectiveBudgets(selfScope(userId), today.getUTCMonth() + 1, today.getUTCFullYear()),
    ]);

    return { transactionsThisMonth, budgetsActive: budgets.length, accountsActive, goalsActive };
  }
}

export const usageService = new UsageService();
