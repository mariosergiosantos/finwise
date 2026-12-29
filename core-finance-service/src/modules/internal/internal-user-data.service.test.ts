jest.mock('../../lib/prisma', () => {
  const model = () => ({ findMany: jest.fn().mockResolvedValue([]), deleteMany: jest.fn().mockResolvedValue({ count: 0 }) });
  return {
    prisma: {
      account: model(), institution: model(), category: model(), transaction: model(), recurringTransaction: model(),
      budget: model(), goal: model(), goalContribution: model(), importedFile: model(), categorizationRule: model(),
      userCategoryVisibility: model(), creditCardBill: model(), openFinanceConnection: model(), openFinanceWebhookEvent: model(),
      investment: model(), financing: model(), transferSuggestion: model(), netWorthSnapshot: model(), transactionRefund: model(), forecastIgnoredItem: model(),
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
    p.investment.findMany.mockResolvedValue([{ id: 'inv1' }]);
    p.financing.findMany.mockResolvedValue([{ id: 'fin1' }]);
    p.goal.findMany.mockResolvedValue([{ id: 'g1', contributions: [{ id: 'c1' }] }]);

    const data = await service.export('user-1');

    expect(Object.keys(data).sort()).toEqual([
      'accounts', 'budgets', 'categories', 'categorizationRules', 'categoryVisibility', 'creditCardBills',
      'financings', 'forecastIgnoredItems', 'goals', 'importedFiles', 'incomePlan', 'institutions', 'investments', 'netWorthSnapshots', 'openFinanceConnections',
      'recurringTransactions', 'transactionRefunds', 'transactions', 'transferSuggestions',
    ]);
    expect(data.investments).toEqual([{ id: 'inv1' }]);
    expect(data.financings).toEqual([{ id: 'fin1' }]);
    expect(data.transactions).toEqual([{ id: 't1' }]);
    expect(data.goals[0].contributions).toHaveLength(1);
    // Os movimentos (aportes, resgates, rendimentos) saem dentro de cada investimento.
    expect(p.investment.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, include: { movements: true } });
    expect((prisma as any).userIncomePlan.findUnique).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    for (const table of ['account', 'institution', 'category', 'transaction', 'recurringTransaction', 'budget', 'goal', 'importedFile', 'categorizationRule', 'userCategoryVisibility', 'creditCardBill', 'openFinanceConnection', 'investment', 'financing', 'transferSuggestion', 'netWorthSnapshot', 'transactionRefund', 'forecastIgnoredItem']) {
      expect(p[table].findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
    }
  });

  it('exporta as sugestões de transferência do usuário', async () => {
    p.transferSuggestion.findMany.mockResolvedValue([{ id: 's1', userId: 'user-1', kind: 'pair', status: 'pending' }]);

    const data = await service.export('user-1');

    expect(data.transferSuggestions).toEqual([{ id: 's1', userId: 'user-1', kind: 'pair', status: 'pending' }]);
    expect(p.transferSuggestion.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('mantém o titular nas contas e as colunas de transferência nas transações (linhas completas, sem select)', async () => {
    p.account.findMany.mockResolvedValue([{ id: 'a1', holderName: 'Maria da Silva' }]);
    p.transaction.findMany.mockResolvedValue([{ id: 't1', exclusionReason: 'own_transfer', pairedTransactionId: 't2', detectionLockedAt: null }]);

    const data = await service.export('user-1');

    expect(data.accounts[0]).toMatchObject({ holderName: 'Maria da Silva' });
    expect(data.transactions[0]).toMatchObject({ exclusionReason: 'own_transfer', pairedTransactionId: 't2' });
    expect(p.account.findMany.mock.calls[0][0].select).toBeUndefined();
    expect(p.transaction.findMany.mock.calls[0][0].select).toBeUndefined();
  });
});

describe('InternalUserDataService.purge', () => {
  it('apaga em ordem segura para as chaves estrangeiras, escopado pelo usuário, e devolve as contagens', async () => {
    p.openFinanceConnection.findMany.mockResolvedValue([{ itemId: 'item-1' }, { itemId: 'item-2' }]);
    p.transaction.deleteMany.mockResolvedValue({ count: 120 });
    p.account.deleteMany.mockResolvedValue({ count: 3 });
    p.investment.deleteMany.mockResolvedValue({ count: 4 });
    p.financing.deleteMany.mockResolvedValue({ count: 2 });
    const order: string[] = [];
    for (const [name, model] of Object.entries(p)) {
      model.deleteMany.mockImplementation(() => {
        order.push(name);
        const counts: Record<string, number> = { transaction: 120, account: 3, investment: 4, financing: 2 };
        return Promise.resolve({ count: counts[name] ?? 0 });
      });
    }

    const result = await service.purge('user-1');

    expect(result).toMatchObject({ transactions: 120, accounts: 3, budgets: 0, investments: 4, financings: 2 });
    // Quem referencia vem antes de quem é referenciado.
    const before = (a: string, b: string) => expect(order.indexOf(a)).toBeLessThan(order.indexOf(b));
    before('goalContribution', 'goal');
    before('transaction', 'recurringTransaction');
    before('transaction', 'creditCardBill');
    before('transaction', 'account');
    before('budget', 'category');
    before('account', 'openFinanceConnection');
    before('openFinanceConnection', 'institution');
    // Posicoes apontam para conta e instituicao: saem antes delas.
    before('investment', 'account');
    before('investment', 'institution');
    before('financing', 'institution');
    expect(p.investment.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.financing.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.account.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.userIncomePlan.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.netWorthSnapshot.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.transactionRefund.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.forecastIgnoredItem.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(p.openFinanceWebhookEvent.deleteMany).toHaveBeenCalledWith({ where: { itemId: { in: ['item-1', 'item-2'] } } });
  });

  it('apaga as sugestões de transferência do usuário, antes das transações, e devolve a contagem', async () => {
    const order: string[] = [];
    for (const [name, model] of Object.entries(p)) {
      model.deleteMany.mockImplementation(() => {
        order.push(name);
        return Promise.resolve({ count: name === 'transferSuggestion' ? 5 : 0 });
      });
    }

    const result = await service.purge('user-1');

    expect(result).toMatchObject({ transferSuggestions: 5 });
    expect(p.transferSuggestion.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(order.indexOf('transferSuggestion')).toBeLessThan(order.indexOf('transaction'));
  });

  it('repetir a eliminação não falha (nada a apagar)', async () => {
    p.openFinanceConnection.findMany.mockResolvedValue([]);

    await expect(service.purge('user-1')).resolves.toMatchObject({ transactions: 0, accounts: 0, investments: 0, financings: 0 });
  });
});
