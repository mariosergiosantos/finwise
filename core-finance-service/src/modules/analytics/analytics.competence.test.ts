jest.mock('../../lib/prisma', () => ({ prisma: { transaction: { findMany: jest.fn() } } }));
jest.mock('../budgets/effective-budgets', () => ({ findEffectiveBudgets: jest.fn() }));
jest.mock('../../lib/logger.decorator', () => ({ Logged: () => (target: unknown) => target }));
jest.mock('../income-plan/income-plan.service', () => ({ incomePlanService: { get: jest.fn() } }));
jest.mock('./future-contributions', () => ({ findFutureContributions: jest.fn() }));

import { prisma } from '../../lib/prisma';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { incomePlanService } from '../income-plan/income-plan.service';
import { findFutureContributions } from './future-contributions';
import { AnalyticsService } from './analytics.service';

const service = new AnalyticsService();

type Range = { gte: Date; lte?: Date; lt?: Date };
const within = (date: Date, { gte, lte, lt }: Range) => date >= gte && (!lte || date <= lte) && (!lt || date < lt);

const category = { id: 'c1', name: 'Eletrônicos', ruleType: 'LIFESTYLE', isSystem: true };
const row = (amount: string, transactionDate: string, billingMonth: string | null) => ({
  amount,
  type: 'expense',
  transactionDate: new Date(transactionDate),
  billingMonth: billingMonth ? new Date(billingMonth) : null,
  category,
  subCategory: null,
});

/** A compra de 29/11 fecha em dezembro; a outra, sem fatura, fica no mês da compra. */
const rows = [row('300', '2026-11-29', '2026-12-01'), row('20', '2026-11-10', null)];

/** Aplica o filtro de competência como o banco faria: `AND[0].OR` de billingMonth ou transactionDate. */
function findMany({ where }: { where: { AND: Array<{ OR: [{ billingMonth: Range }, { transactionDate: Range }] }> } }) {
  const [byBilling, byPurchase] = where.AND[0].OR;
  return Promise.resolve(rows.filter((r) => (r.billingMonth ? within(r.billingMonth, byBilling.billingMonth) : within(r.transactionDate, byPurchase.transactionDate))));
}

beforeEach(() => {
  jest.resetAllMocks();
  (prisma.transaction.findMany as jest.Mock).mockImplementation(findMany);
  (findEffectiveBudgets as jest.Mock).mockResolvedValue([{ monthlyLimit: 100, category }]);
  (incomePlanService.get as jest.Mock).mockResolvedValue({ essentialPct: 50, lifestylePct: 30, futurePct: 20 });
  (findFutureContributions as jest.Mock).mockResolvedValue({ goalContributions: 0, investmentTransfers: 0 });
  jest.spyOn(service, 'getSaaSHunter').mockResolvedValue([]);
});

describe('AnalyticsService: mês de competência', () => {
  it.each([
    [11, 20, false],
    [12, 300, true],
  ])('mês %i: gasto, orçamento e variância contam %i', async (month, spent, over) => {
    expect(await service.getBudgetSpending('user-1', month, 2026)).toEqual({ Eletrônicos: spent });

    const [variance] = await service.getBudgetVariance('user-1', month, 2026);
    expect(variance).toMatchObject({ actualSpent: spent, isOverBudget: over });

    const overview = await service.getOverview('user-1', month, 2026);
    expect(overview.totalSpent).toBe(spent);
    expect(overview.budgetAccuracy[0]).toMatchObject({ actualSpent: spent, isOverBudget: over });
  });

  it('a regra do plano usa o mês da fatura', async () => {
    (prisma.transaction.findMany as jest.Mock).mockImplementation(async (args) => [
      ...(await findMany(args)),
      { amount: '1000', type: 'income', category: null, subCategory: null },
    ]);

    expect((await service.getRule503020('user-1', 12, 2026)).lifestylePercent).toBe(30);
    expect((await service.getRule503020('user-1', 11, 2026)).lifestylePercent).toBe(2);
  });

  it('a série de 6 meses põe cada gasto no mês de competência', async () => {
    const series = await service.getSummary('user-1', 12, 2026);

    expect(series.slice(-2).map((item) => item.expenses)).toEqual([20, 300]);
  });

  it('a comparação com os meses anteriores agrupa pela competência', async () => {
    // Visto de janeiro/2027: a base são dois meses (novembro com 20 e dezembro com 300), não um só.
    const overview = await service.getOverview('user-1', 1, 2027);

    expect(overview.changes).toMatchObject({ monthsCompared: 2, previousAverage: 160 });
  });
});
