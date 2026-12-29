jest.mock('../../lib/prisma', () => ({ prisma: { transaction: { findMany: jest.fn(), groupBy: jest.fn() } } }));
jest.mock('../accounts/account.service', () => ({ accountService: { getSummary: jest.fn() } }));
jest.mock('../analytics/analytics.service', () => ({ AnalyticsService: jest.fn() }));
jest.mock('../goals/goal.service', () => ({ GoalService: jest.fn() }));
jest.mock('../recurring/recurring.service', () => ({ RecurringService: jest.fn() }));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { matchesWhere } from '../../test/where-matcher';
import { AiToolsService } from './ai-tools.service';

const db = prisma as unknown as { transaction: { findMany: jest.Mock; groupBy: jest.Mock } };
const getSummary = jest.fn();
const service = new AiToolsService({ accounts: { getSummary }, now: () => new Date(Date.UTC(2026, 11, 15)) } as never);
const self: DataScope = { requesterId: 'me', mode: 'self', sharedOwnerIds: [], includeOwn: true };

const row = (description: string, amount: number, date: string, billingMonth: string | null, over: Record<string, unknown> = {}) => ({
  userId: 'me', accountId: 'c1', type: 'expense', excludedFromTotals: false, description, amount,
  transactionDate: new Date(date), billingMonth: billingMonth ? new Date(billingMonth) : null,
  merchantKey: null, category: null, subCategory: null, account: { sharedWithFamily: false, name: 'Roxinho' }, ...over,
});

/** A compra de 29/11 fecha em dezembro; a padaria, sem fatura, fica no mês da compra. */
const rows = [
  row('Fone', 300, '2026-11-29', '2026-12-01'),
  row('Padaria', 20, '2026-11-25', null),
];

beforeEach(() => {
  jest.resetAllMocks();
  db.transaction.findMany.mockImplementation(async ({ where }) => rows.filter((item) => matchesWhere(item, where)));
  db.transaction.groupBy.mockImplementation(async ({ by, where }) => {
    const [key] = by as ['type' | 'accountId'];
    const found = rows.filter((item) => matchesWhere(item, where));
    return [...new Set(found.map((item) => item[key]))].map((value) => {
      const group = found.filter((item) => item[key] === value);
      return { [key]: value, _sum: { amount: group.reduce((sum, item) => sum + item.amount, 0) }, _count: { _all: group.length } };
    });
  });
});

const custom = (from: string, to: string) => ({ period: 'custom', from, to });
const search = async (period: Record<string, unknown>) =>
  service.searchTransactions(self, { ...period, sortBy: 'date_desc', limit: 10 } as never);
const aggregate = (period: Record<string, unknown>, over: Record<string, unknown> = {}) =>
  service.aggregateTransactions(self, { ...period, groupBy: 'month', topN: 10, compareWithPreviousPeriod: false, ...over } as never);

describe('AiToolsService: mês de competência', () => {
  it('em meses inteiros, a compra de 29/11 entra em dezembro e não em novembro', async () => {
    const december = await search(custom('2026-12-01', '2026-12-31'));
    const november = await search(custom('2026-11-01', '2026-11-30'));

    expect(december.totals.expenses).toBe(300);
    expect(december.transactions).toEqual([expect.objectContaining({ description: 'Fone', date: '2026-11-29', billingMonth: '2026-12' })]);
    expect(november.totals.expenses).toBe(20);
    expect(november.transactions.map((item) => item.description)).toEqual(['Padaria']);
    expect(november.transactions[0]).not.toHaveProperty('billingMonth');
    expect((await aggregate({ period: 'current_month' })).groups).toEqual([expect.objectContaining({ name: '2026-12', expenses: 300 })]);
  });

  it('de 01/12 a 31/12 comparado, a compra conta só no período atual', async () => {
    const result = await aggregate(custom('2026-12-01', '2026-12-31'), { compareWithPreviousPeriod: true });

    expect(result.totals.expenses).toBe(300);
    expect(result.previousPeriod).toMatchObject({ from: '2026-11-01', to: '2026-11-30', expenses: 20 });
  });

  it('de 01/12 a 30/12 o anterior (novembro inteiro) segue pela data da compra, sem sumir nem duplicar', async () => {
    const result = await aggregate(custom('2026-12-01', '2026-12-30'), { compareWithPreviousPeriod: true });

    expect(result.totals.expenses).toBe(0);
    expect(result.previousPeriod).toMatchObject({ from: '2026-11-01', to: '2026-11-30', expenses: 320 });
  });

  it('de 20 a 30/11 (intervalo parcial) entra e agrupa em novembro', async () => {
    const result = await aggregate(custom('2026-11-20', '2026-11-30'));

    expect(result.groups).toEqual([expect.objectContaining({ name: '2026-11', expenses: 320 })]);
  });

  it('as compras do mês por cartão usam a fatura do mês corrente', async () => {
    getSummary.mockResolvedValue({ accounts: [{ id: 'c1', name: 'Roxinho', type: 'credit_card', userId: 'me' }], creditCards: [] });

    const result = await service.creditCards(self, {} as never);

    expect(result.cards[0].currentMonthPurchases).toBe(300);
  });

  it('o escopo familiar mantém a restrição de usuário junto da competência', async () => {
    const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
    rows.push(
      row('Compartilhada', 50, '2026-11-29', '2026-12-01', { userId: 'partner', account: { sharedWithFamily: true, name: 'Casa' } }),
      row('Privada', 70, '2026-11-29', '2026-12-01', { userId: 'partner' }),
      row('Estranho', 90, '2026-11-29', '2026-12-01', { userId: 'stranger', account: { sharedWithFamily: true, name: 'X' } }),
    );

    const result = await service.searchTransactions(family, { ...custom('2026-12-01', '2026-12-31'), sortBy: 'date_desc', limit: 10 } as never);
    rows.splice(2);

    expect(result.transactions.map((item) => item.description).sort()).toEqual(['Compartilhada', 'Fone']);
  });
});
