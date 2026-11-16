jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findUnique: jest.fn(), delete: jest.fn() },
    transaction: { count: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { AccountService } from './account.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;

beforeEach(() => jest.clearAllMocks());

describe('delete de conta de investimentos', () => {
  const positions = { countPositionsByAccount: jest.fn() };
  const service = new AccountService(undefined, positions);

  beforeEach(() => {
    db.account.findUnique.mockResolvedValue({ id: 'inv-acc', type: 'investment', source: 'manual' });
    db.transaction.count.mockResolvedValue(0);
    db.account.delete.mockResolvedValue({});
  });

  it('bloqueia quando há investimentos atrelados', async () => {
    positions.countPositionsByAccount.mockResolvedValue(2);

    await expect(service.delete('user-1', 'inv-acc')).resolves.toEqual({ hasInvestments: true });
    expect(positions.countPositionsByAccount).toHaveBeenCalledWith('user-1', 'inv-acc');
    expect(db.account.delete).not.toHaveBeenCalled();
  });

  it('exclui quando não há investimentos atrelados', async () => {
    positions.countPositionsByAccount.mockResolvedValue(0);

    await expect(service.delete('user-1', 'inv-acc')).resolves.toEqual({ ok: true });
    expect(db.account.delete).toHaveBeenCalled();
  });

  it('com o wealth fora do ar, não apaga às cegas', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    positions.countPositionsByAccount.mockRejectedValue(new Error('timeout'));

    await expect(service.delete('user-1', 'inv-acc')).resolves.toEqual({ investmentsUnavailable: true });
    expect(db.account.delete).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('contas de outros tipos não consultam o wealth', async () => {
    db.account.findUnique.mockResolvedValue({ id: 'a1', type: 'checking', source: 'manual' });

    await expect(service.delete('user-1', 'a1')).resolves.toEqual({ ok: true });
    expect(positions.countPositionsByAccount).not.toHaveBeenCalled();
  });

  it('sem wealth configurado, segue o fluxo normal', async () => {
    await expect(new AccountService(undefined, null).delete('user-1', 'inv-acc')).resolves.toEqual({ ok: true });
  });
});
