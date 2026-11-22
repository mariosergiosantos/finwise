jest.mock('../../lib/plan-usage', () => ({
  countMonthlyTransactions: jest.fn(),
  countActiveAccounts: jest.fn(),
  countActiveGoals: jest.fn(),
}));
jest.mock('../budgets/effective-budgets', () => ({ findEffectiveBudgets: jest.fn() }));

import { countActiveAccounts, countActiveGoals, countMonthlyTransactions } from '../../lib/plan-usage';
import { findEffectiveBudgets } from '../budgets/effective-budgets';
import { UsageService } from './usage.service';

describe('UsageService.get', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (countMonthlyTransactions as jest.Mock).mockResolvedValue(32);
    (countActiveAccounts as jest.Mock).mockResolvedValue(2);
    (countActiveGoals as jest.Mock).mockResolvedValue(1);
    (findEffectiveBudgets as jest.Mock).mockResolvedValue([{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }]);
  });

  it('junta as quatro contagens, contando so os orcamentos em vigor', async () => {
    const usage = await new UsageService().get('user-1', new Date(2026, 10, 14));

    expect(usage).toEqual({ transactionsThisMonth: 32, budgetsActive: 3, accountsActive: 2, goalsActive: 1 });
    expect(countMonthlyTransactions).toHaveBeenCalledWith('user-1');
    expect(countActiveAccounts).toHaveBeenCalledWith('user-1');
    expect(countActiveGoals).toHaveBeenCalledWith('user-1');
  });

  it('o mes corrente segue o relogio do Brasil: 01:00 UTC de 1/dez ainda e novembro (PLAN-02)', async () => {
    await new UsageService().get('user-1', new Date('2026-12-01T01:00:00.000Z'));

    const [, month, year] = (findEffectiveBudgets as jest.Mock).mock.calls[0];
    expect([month, year]).toEqual([11, 2026]);
  });

  it('busca os orcamentos do mes corrente e so os do proprio usuario (sem familia)', async () => {
    await new UsageService().get('user-1', new Date(2026, 10, 14));

    const [scope, month, year] = (findEffectiveBudgets as jest.Mock).mock.calls[0];
    expect(scope).toMatchObject({ requesterId: 'user-1' });
    expect([month, year]).toEqual([11, 2026]);
  });
});
