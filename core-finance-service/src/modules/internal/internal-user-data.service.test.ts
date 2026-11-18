jest.mock('../../lib/prisma', () => {
  const model = () => ({ findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
  return {
    prisma: {
      account: model(), institution: model(), category: model(), transaction: model(), recurringTransaction: model(),
      budget: model(), goal: model(), goalContribution: model(), importedFile: model(), categorizationRule: model(),
      userCategoryVisibility: model(), creditCardBill: model(), openFinanceConnection: model(), openFinanceWebhookEvent: model(),
      userIncomePlan: { ...model(), findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
    },
  };
});

import { prisma } from '../../lib/prisma';
import { InternalUserDataService } from './internal-user-data.service';

const service = new InternalUserDataService();
const { $transaction: _tx, ...models } = prisma as unknown as Record<string, { findMany: jest.Mock; deleteMany: jest.Mock }>;
const p = models;

beforeEach(() => {
  for (const model of Object.values(p)) {
    model.findMany.mockReset().mockResolvedValue([]);
    model.deleteMany.mockReset().mockResolvedValue({ count: 0 });
  }
});

describe('InternalUserDataService.export', () => {
  it('lê tudo do usuário, e só dele, em todas as tabelas', async () => {
    p.transaction.findMany.mockResolvedValue([{ id: 't1' }]);
    p.goal.findMany.mockResolvedValue([{ id: 'g1', contributions: [{ id: 'c1' }] }]);

    const data = await service.export('user-1');

    expect(Object.keys(data).sort()).toEqual([
      'accounts', 'budgets', 'categories', 'categorizationRules', 'categoryVisibility', 'creditCardBills',
      'goals', 'importedFiles', 'incomePlan', 'institutions', 'openFinanceConnections', 'recurringTransactions', 'transactions',
    ]);
    expect(data.transactions).toEqual([{ id: 't1' }]);
    expect(data.goals[0].contributions).toHaveLength(1);
    expect((prisma as any).userIncomePlan.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    for (const table of ['account', 'institution', 'category', 'transaction', 'recurringTransaction', 'budget', 'goal', 'importedFile', 'categorizationRule', 'userCategoryVisibility', 'creditCardBill', 'openFinanceConnection']) {
      expect(p[table].findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
    }
  });
});

describe('InternalUserDataService.purge', () => {
  it('apaga em ordem segura para as chaves estrangeiras, escopado pelo usuário, e devolve as contagens', async () => {
    p.openFinanceConnection.findMany.mockResolvedValue([{ itemId: 'item-1' }, { itemId: 'item-2' }]);
    p.transaction.deleteMany.mockResolvedValue({ count: 120 });
    p.account.deleteMany.mockResolvedValue({ count: 3 });
    const order: string[] = [];
    for (const [name, model] of Object.entries(p)) {
      model.deleteMany.mockImplementation(() => {
        order.push(name);
        return Promise.resolve({ count: name === 'transaction' ? 120 : name === 'account' ? 3 : 0 });
      });
    }

    const result = await service.purge('user-1');

    expect(result).toMatchObject({ transactions: 120, accounts: 3, budgets: 0 });
    // Quem referencia vem antes de quem é referenciado.
    const before = (a: string, b: string) => expect(order.indexOf(a)).toBeLessThan(order.indexOf(b));
    before('goalContribution', 'goal');
    before('transaction', 'recurringTransaction');
    before('transaction', 'creditCardBill');
    before('transaction', 'account');
    before('budget', 'category');
    before('account', 'openFinanceConnection');
    before('openFinanceConnection', 'institution');
    expect(p.account.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.userIncomePlan.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.openFinanceWebhookEvent.deleteMany).toHaveBeenCalledWith({ where: { itemId: { in: ['item-1', 'item-2'] } } });
  });

  it('repetir a eliminação não falha (nada a apagar)', async () => {
    p.openFinanceConnection.findMany.mockResolvedValue([]);

    await expect(service.purge('user-1')).resolves.toMatchObject({ transactions: 0, accounts: 0 });
  });
});
