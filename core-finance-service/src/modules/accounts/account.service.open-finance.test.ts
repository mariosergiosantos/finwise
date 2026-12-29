jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    transaction: { count: jest.fn(), findMany: jest.fn() },
    creditCardBill: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { AccountService } from './account.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const NOW = new Date('2026-11-15T12:00:00.000Z');
const service = new AccountService(() => NOW);
const connected = {
  id: 'acc-1',
  userId: 'user-1',
  name: 'Conta',
  type: 'checking',
  source: 'open_finance',
  initialBalance: '0',
  providerBalance: '1200.50',
  providerBalanceAt: new Date('2026-11-06'),
  creditLimit: null,
  availableCreditLimit: null,
  institution: null,
  institutionName: null,
};

describe('AccountService com contas conectadas', () => {
  beforeEach(() => jest.resetAllMocks());

  it('usa o saldo do banco no resumo', async () => {
    db.account.findMany.mockResolvedValue([connected]);
    db.transaction.findMany.mockResolvedValue([{ accountId: 'acc-1', type: 'expense', amount: '500' }]);

    const summary = await service.getSummary('user-1');

    expect(summary.totalBalance).toBe(1200.5);
    expect(summary.accounts[0]).toMatchObject({ balance: 1200.5, providerBalance: 1200.5, source: 'open_finance' });
  });

  it('expoe limite do cartao como numero', async () => {
    db.account.findMany.mockResolvedValue([
      { ...connected, type: 'credit_card', providerBalance: '300', creditLimit: '5000', availableCreditLimit: '4700' },
    ]);
    db.transaction.findMany.mockResolvedValue([]);
    db.creditCardBill.findMany.mockResolvedValue([]);

    const summary = await service.getSummary('user-1');

    expect(summary.accounts[0]).toMatchObject({ balance: -300, creditLimit: 5000, availableCreditLimit: 4700 });
    expect(summary.totalBalance).toBe(0);
    expect(summary.creditCards[0]).toMatchObject({ usedLimit: 300, outstanding: 300 });
  });

  describe('cartao de credito fora do saldo de contas', () => {
    const card = {
      ...connected,
      id: 'card-1',
      name: 'PERSONNALITE MC BLACK',
      type: 'credit_card',
      providerBalance: '20984.13',
      creditLimit: '22000',
      availableCreditLimit: '1015.87',
    };

    it('nao soma o cartao no saldo, expoe a divida e a visao do cartao', async () => {
      db.account.findMany.mockResolvedValue([connected, card]);
      db.transaction.findMany
        .mockResolvedValueOnce([]) // saldo das contas
        .mockResolvedValueOnce([
          { accountId: 'card-1', type: 'expense', amount: '7377.11', description: 'Compras', excludedFromTotals: false, billingDate: new Date('2026-12-01T00:00:00.000Z') },
          { accountId: 'card-1', type: 'income', amount: '11957.29', description: 'PAGAMENTO COM SALDO', excludedFromTotals: false, billingDate: new Date('2026-12-01T00:00:00.000Z') },
        ]);
      db.creditCardBill.findMany.mockResolvedValue([
        { accountId: 'card-1', dueDate: new Date('2026-11-03T00:00:00.000Z'), totalAmount: '12085.29' },
        { accountId: 'card-1', dueDate: new Date('2026-10-03T00:00:00.000Z'), totalAmount: '10293.61' },
      ]);

      const summary = await service.getSummary('user-1');

      expect(summary.totalBalance).toBe(1200.5);
      expect(summary.creditCardDebt).toBe(20984.13);
      expect(summary.creditCards).toEqual([
        {
          accountId: 'card-1',
          connected: true,
          creditLimit: 22000,
          availableCreditLimit: 1015.87,
          usedLimit: 20984.13,
          outstanding: 20984.13,
          lastClosedBill: { dueDate: '2026-11-03', totalAmount: 12085.29 },
          openBill: { month: '2026-12', estimatedAmount: 7377.11, partial: true },
        },
      ]);
      // o cartao continua na lista de contas, para clientes antigos
      expect(summary.accounts.map((a) => a.id)).toEqual(['acc-1', 'card-1']);
    });

    it('busca faturas e compras so dos cartoes conectados, numa consulta cada', async () => {
      db.account.findMany.mockResolvedValue([card, { ...card, id: 'manual-card', source: 'manual', providerBalance: null }]);
      db.transaction.findMany.mockResolvedValue([]);
      db.creditCardBill.findMany.mockResolvedValue([
        { accountId: 'card-1', dueDate: new Date('2026-11-03T00:00:00.000Z'), totalAmount: '100' },
      ]);

      await service.getSummary('user-1');

      expect(db.creditCardBill.findMany).toHaveBeenCalledTimes(1);
      expect(db.creditCardBill.findMany).toHaveBeenCalledWith({
        where: { userId: { in: ['user-1'] }, accountId: { in: ['card-1'] } },
        orderBy: { dueDate: 'desc' },
        select: { accountId: true, dueDate: true, totalAmount: true },
      });
      // a fatura em aberto inclui compras pendentes: nao filtra por status
      const range = { gte: new Date('2026-12-01T00:00:00.000Z'), lt: new Date('2027-01-01T00:00:00.000Z') };
      expect(db.transaction.findMany).toHaveBeenLastCalledWith({
        where: {
          userId: { in: ['user-1'] },
          accountId: { in: ['card-1'] },
          OR: [{ billingMonthLockedAt: null, billingDate: range }, { billingMonthLockedAt: { not: null }, billingMonth: range }],
        },
        select: {
          accountId: true, type: true, amount: true, description: true, excludedFromTotals: true,
          billingDate: true, billingMonth: true, billingMonthLockedAt: true,
        },
      });
    });

    it('a compra movida à mão entra na estimativa do mês escolhido', async () => {
      db.account.findMany.mockResolvedValue([card]);
      db.transaction.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([
        {
          accountId: 'card-1', type: 'expense', amount: '50', description: 'Compra', excludedFromTotals: false,
          billingDate: new Date('2027-01-01T00:00:00.000Z'), billingMonth: new Date('2026-12-01T00:00:00.000Z'), billingMonthLockedAt: new Date(),
        },
      ]);
      db.creditCardBill.findMany.mockResolvedValue([
        { accountId: 'card-1', dueDate: new Date('2026-11-03T00:00:00.000Z'), totalAmount: '100' },
      ]);

      const summary = await service.getSummary('user-1');

      expect(summary.creditCards[0].openBill).toMatchObject({ month: '2026-12', estimatedAmount: 50 });
    });

    it('cartao manual sai do saldo e nao dispara consulta de faturas', async () => {
      db.account.findMany.mockResolvedValue([{ ...card, id: 'manual-card', source: 'manual', providerBalance: null, creditLimit: null, availableCreditLimit: null }]);
      db.transaction.findMany.mockResolvedValue([{ accountId: 'manual-card', type: 'expense', amount: '350.40' }]);

      const summary = await service.getSummary('user-1');

      expect(summary.totalBalance).toBe(0);
      expect(summary.creditCardDebt).toBe(350.4);
      expect(summary.creditCards[0]).toMatchObject({ accountId: 'manual-card', connected: false, outstanding: 350.4, openBill: null });
      expect(db.creditCardBill.findMany).not.toHaveBeenCalled();
      expect(db.transaction.findMany).toHaveBeenCalledTimes(1);
    });
  });

  it('nao expoe o id do provedor', async () => {
    db.account.findMany.mockResolvedValue([{ ...connected, externalId: 'pluggy-acc' }]);

    const [account] = await service.list('user-1', false);

    expect(account).not.toHaveProperty('externalId');
  });

  it('descarta saldo e tipo ao editar conta conectada, mantendo nome e compartilhamento', async () => {
    db.account.findUnique.mockResolvedValue({ source: 'open_finance' });
    db.account.update.mockResolvedValue(connected);

    await service.update('user-1', 'acc-1', { name: 'Minha conta', sharedWithFamily: true, initialBalance: 999, type: 'savings' });

    expect(db.account.update.mock.calls[0][0].data).toEqual({ name: 'Minha conta', sharedWithFamily: true });
  });

  it('segue permitindo editar saldo inicial em conta manual', async () => {
    db.account.findUnique.mockResolvedValue({ source: 'manual' });
    db.account.update.mockResolvedValue({ ...connected, source: 'manual', providerBalance: null });

    await service.update('user-1', 'acc-1', { initialBalance: 999 });

    expect(db.account.update.mock.calls[0][0].data).toEqual({ initialBalance: 999 });
  });

  it('nao exclui conta conectada, que voltaria na proxima sincronizacao', async () => {
    db.account.findUnique.mockResolvedValue({ id: 'acc-1', source: 'open_finance' });

    await expect(service.delete('user-1', 'acc-1')).resolves.toEqual({ readOnly: true });
    expect(db.account.delete).not.toHaveBeenCalled();
  });
});
