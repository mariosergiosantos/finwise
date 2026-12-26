jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    transaction: { findMany: jest.fn(), create: jest.fn(), updateMany: jest.fn() },
    $executeRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));
jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));
jest.mock('../../lib/account-ownership', () => ({
  assertInstitutionOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

import { prisma } from '../../lib/prisma';
import { AccountService } from './account.service';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
const service = new AccountService(() => new Date('2026-11-20T15:00:00.000Z'));
const db = prisma as unknown as { account: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock } };

const record = (overrides: Record<string, unknown> = {}) => ({
  id: 'acc-1', userId: 'user-1', name: 'Nubank', type: 'credit_card', institutionName: null, institutionId: INSTITUTION_ID,
  institution: null, color: null, initialBalance: '0', sharedWithFamily: false, archivedAt: null, source: 'manual',
  externalId: null, connectionId: null, providerBalance: null, providerBalanceAt: null, creditLimit: null,
  availableCreditLimit: null, closeDate: null, dueDate: null, closingDay: null, dueDay: null, lastFour: null,
  createdAt: new Date(), updatedAt: new Date(), ...overrides,
});

beforeEach(() => {
  jest.resetAllMocks();
  (prisma.$transaction as jest.Mock).mockImplementation((run: (tx: unknown) => unknown) => run(prisma));
  (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
});

describe('AccountService — ciclo do cartão manual', () => {
  it('cria o cartão guardando fechamento, vencimento e limite', async () => {
    db.account.create.mockResolvedValue(record({ closingDay: 10, dueDay: 17, creditLimit: '5000' }));

    const result = await service.create('user-1', {
      name: 'Nubank', type: 'credit_card', institutionId: INSTITUTION_ID, sharedWithFamily: false,
      closingDay: 10, dueDay: 17, creditLimit: 5000,
    } as never);

    expect(db.account.create.mock.calls[0][0].data).toMatchObject({ closingDay: 10, dueDay: 17, creditLimit: 5000 });
    expect(result).toMatchObject({ closingDay: 10, dueDay: 17, creditLimit: 5000 });
  });

  it('conta que não é cartão ignora o ciclo e o limite', async () => {
    db.account.create.mockResolvedValue(record({ type: 'checking' }));

    await service.create('user-1', {
      name: 'Conta', type: 'checking', institutionId: INSTITUTION_ID, sharedWithFamily: false,
      closingDay: 10, dueDay: 17, creditLimit: 5000,
    } as never);

    const data = db.account.create.mock.calls[0][0].data;
    expect(data.closingDay).toBeUndefined();
    expect(data.dueDay).toBeUndefined();
    expect(data.creditLimit).toBeUndefined();
  });

  it('edita o ciclo de um cartão manual e permite limpar (null)', async () => {
    db.account.findUnique.mockResolvedValue({ source: 'manual', type: 'credit_card' });
    db.account.update.mockResolvedValue(record());

    await service.update('user-1', 'acc-1', { closingDay: null, dueDay: null, creditLimit: null } as never);

    expect(db.account.update.mock.calls[0][0].data).toMatchObject({ closingDay: null, dueDay: null, creditLimit: null });
  });

  it('cartão conectado aceita o ciclo da pessoa, mas o limite segue vindo do banco', async () => {
    db.account.findUnique.mockResolvedValue({ source: 'open_finance', type: 'credit_card' });
    db.account.update.mockResolvedValue(record({ source: 'open_finance' }));

    await service.update('user-1', 'acc-1', { name: 'Novo', closingDay: 5, dueDay: 12, creditLimit: 1 } as never);

    const data = db.account.update.mock.calls[0][0].data;
    expect(data).toMatchObject({ name: 'Novo', closingDay: 5, dueDay: 12 });
    expect(data.creditLimit).toBeUndefined();
  });

  describe('recálculo do histórico', () => {
    const transaction = () => prisma.transaction as unknown as { findMany: jest.Mock; updateMany: jest.Mock };
    const stored = { source: 'manual', type: 'credit_card', closingDay: 25, dueDay: 5, closeDate: null, dueDate: null };
    const purchase = {
      id: 'tx-1', source: 'manual', externalId: null, installmentNumber: null, bill: null, recurring: null,
      transactionDate: new Date('2026-11-29'), billingDate: new Date('2026-11-29'), billingMonth: null,
    };

    beforeEach(() => {
      db.account.update.mockResolvedValue(record());
      transaction().findMany.mockResolvedValue([purchase]);
    });

    it('preencher o ciclo grava o mês das compras do cartão na mesma transação', async () => {
      db.account.findUnique.mockResolvedValue({ ...stored, closingDay: null, dueDay: null });
      db.account.update.mockResolvedValue(record({ closingDay: 25, dueDay: 5 }));

      await service.update('user-1', 'acc-1', { closingDay: 25, dueDay: 5 } as never);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(transaction().findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1', accountId: 'acc-1' });
      expect(transaction().updateMany.mock.calls[0][0]).toEqual({
        where: { id: { in: ['tx-1'] }, userId: 'user-1', accountId: 'acc-1', billingMonthLockedAt: null },
        data: { billingDate: new Date('2027-01-05'), billingMonth: new Date('2027-01-01') },
      });
    });

    it.each([
      ['o mesmo ciclo reenviado', { closingDay: 25, dueDay: 5 }],
      ['só o nome', { name: 'Novo' }],
    ])('%s não lê nem grava transações', async (_name, data) => {
      db.account.findUnique.mockResolvedValue(stored);

      await service.update('user-1', 'acc-1', data as never);

      expect(transaction().findMany).not.toHaveBeenCalled();
      expect(transaction().updateMany).not.toHaveBeenCalled();
    });

    it('limpar o ciclo volta ao das datas do banco', async () => {
      const bank = { closeDate: new Date('2026-11-10'), dueDate: new Date('2026-11-17') };
      db.account.findUnique.mockResolvedValue({ ...stored, ...bank, source: 'open_finance' });
      db.account.update.mockResolvedValue(record({ ...bank, source: 'open_finance' }));
      transaction().findMany.mockResolvedValue([{ ...purchase, billingDate: new Date('2027-01-05'), billingMonth: new Date('2026-12-01') }]);

      await service.update('user-1', 'acc-1', { closingDay: null, dueDay: null } as never);

      expect(transaction().updateMany.mock.calls[0][0].data).toEqual({
        billingDate: new Date('2026-12-17'),
        billingMonth: new Date('2026-12-01'),
      });
    });

    it('cartão que deixa de ser cartão perde o mês da fatura', async () => {
      db.account.findUnique.mockResolvedValue(stored);
      db.account.update.mockResolvedValue(record({ type: 'checking', closingDay: 25, dueDay: 5 }));
      transaction().findMany.mockResolvedValue([{ ...purchase, billingDate: new Date('2027-01-05'), billingMonth: new Date('2026-12-01') }]);

      await service.update('user-1', 'acc-1', { type: 'checking' } as never);

      // O ajuste manual era da fatura: sem cartão não há como desfazê-lo na tela, então sai junto.
      expect(transaction().updateMany.mock.calls[0][0]).toEqual({
        where: { userId: 'user-1', accountId: 'acc-1', billingMonthLockedAt: { not: null } },
        data: { billingMonthLockedAt: null },
      });
      expect(transaction().updateMany.mock.calls[1][0].data).toEqual({ billingDate: new Date('2026-11-29'), billingMonth: null });
    });
  });
});
