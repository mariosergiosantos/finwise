jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn() },
  },
}));

jest.mock('../budgets/effective-budgets', () => ({
  findEffectiveBudgets: jest.fn(),
}));

jest.mock('../../lib/logger.decorator', () => ({
  Logged: () => (target: unknown) => target,
}));

jest.mock('../income-plan/income-plan.service', () => ({
  incomePlanService: { get: async () => ({ essentialPct: 50, lifestylePct: 30, futurePct: 20, preset: '50-30-20', isCustomized: false }) },
}));

// Le de proposito as pontas fora dos totais (aportes e transferencias para investimento);
// testado a parte em future-contributions.test.ts.
jest.mock('./future-contributions', () => ({
  findFutureContributions: async () => ({ goalContributions: 0, investmentTransfers: 0 }),
}));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();
const txFindMany = prisma.transaction.findMany as jest.Mock;
// Os orçamentos vigentes (versão por mês) são testados em effective-budgets.test.ts.
const budgetFindMany = findEffectiveBudgets as jest.Mock;
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
const familyTransactions = {
  OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, account: { sharedWithFamily: true } }],
};

beforeEach(() => jest.resetAllMocks());

describe('AnalyticsService (visão familiar)', () => {
  it('soma os limites de orçamentos da mesma categoria de membros diferentes', async () => {
    budgetFindMany.mockResolvedValue([
      { monthlyLimit: '300', category: { id: 'c1', name: 'Mercado' } },
      // Categoria personalizada de outro membro: id diferente, mesmo nome.
      { monthlyLimit: '200', category: { id: 'c1-partner', name: 'Mercado' } },
      { monthlyLimit: '100', category: { id: 'c2', name: 'Lazer' } },
    ]);
    txFindMany.mockResolvedValue([{ amount: '450', category: { name: 'Mercado' } }]);

    const result = await service.getBudgetVariance(family, 9, 2026);

    expect(budgetFindMany).toHaveBeenCalledWith(family, 9, 2026);
    expect(txFindMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining(familyTransactions),
    }));
    expect(result).toEqual([
      expect.objectContaining({ category: 'Mercado', budgetLimit: 500, actualSpent: 450, isOverBudget: false }),
      expect.objectContaining({ category: 'Lazer', budgetLimit: 100, actualSpent: 0 }),
    ]);
  });

  it('aplica o escopo em overview, resumo, gastos por orçamento, regra 50-30-20 e assinaturas', async () => {
    txFindMany.mockResolvedValue([]);
    budgetFindMany.mockResolvedValue([{ monthlyLimit: '100', category: null }]);

    const overview = await service.getOverview(family, 9, 2026);
    await service.getSummary(family);
    await service.getBudgetSpending(family, 9, 2026);
    await service.getRule503020(family, 9, 2026);

    expect(overview.budgetAccuracy).toEqual([expect.objectContaining({ category: 'Outros', budgetLimit: 100 })]);
    for (const [args] of txFindMany.mock.calls) {
      expect(args.where).toMatchObject(familyTransactions);
    }
  });
});
