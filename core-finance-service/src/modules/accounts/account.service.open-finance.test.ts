jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn(), findUnique: jest.fn(), update: jest.fn(), delete: jest.fn() },
    transaction: { count: jest.fn(), findMany: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { AccountService } from './account.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;
const service = new AccountService();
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

    const summary = await service.getSummary('user-1');

    expect(summary.accounts[0]).toMatchObject({ balance: -300, creditLimit: 5000, availableCreditLimit: 4700 });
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
