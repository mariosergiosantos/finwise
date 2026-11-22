jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findUnique: jest.fn(), delete: jest.fn(), update: jest.fn() },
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

  it('com a contagem de posições falhando, não apaga às cegas', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    positions.countPositionsByAccount.mockRejectedValue(new Error('timeout'));

    await expect(service.delete('user-1', 'inv-acc')).resolves.toEqual({ investmentsUnavailable: true });
    expect(db.account.delete).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('contas de outros tipos não consultam as posições', async () => {
    db.account.findUnique.mockResolvedValue({ id: 'a1', type: 'checking', source: 'manual' });

    await expect(service.delete('user-1', 'a1')).resolves.toEqual({ ok: true });
    expect(positions.countPositionsByAccount).not.toHaveBeenCalled();
  });
});

describe('update de conta de investimentos (WEA-02)', () => {
  const positions = { countPositionsByAccount: jest.fn() };
  const service = new AccountService(undefined, positions);

  beforeEach(() => {
    db.account.findUnique.mockResolvedValue({ type: 'investment', source: 'manual' });
    db.account.update.mockResolvedValue({ id: 'inv-acc', type: 'checking', name: 'Corretora', initialBalance: 0 });
  });

  it('recusa trocar o tipo enquanto houver posições atreladas', async () => {
    positions.countPositionsByAccount.mockResolvedValue(1);

    await expect(service.update('user-1', 'inv-acc', { type: 'checking' })).resolves.toEqual({ hasInvestments: true });
    expect(positions.countPositionsByAccount).toHaveBeenCalledWith('user-1', 'inv-acc');
    expect(db.account.update).not.toHaveBeenCalled();
  });

  it('com a contagem de posições falhando, não troca o tipo às cegas', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    positions.countPositionsByAccount.mockRejectedValue(new Error('timeout'));

    await expect(service.update('user-1', 'inv-acc', { type: 'checking' })).resolves.toEqual({ investmentsUnavailable: true });
    expect(db.account.update).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  it('troca o tipo quando a conta não tem posições', async () => {
    positions.countPositionsByAccount.mockResolvedValue(0);

    await service.update('user-1', 'inv-acc', { type: 'checking' });

    expect(db.account.update).toHaveBeenCalled();
  });

  it('renomear (ou mandar o mesmo tipo) não consulta as posições', async () => {
    await service.update('user-1', 'inv-acc', { name: 'Outro nome' });
    await service.update('user-1', 'inv-acc', { type: 'investment' });

    expect(positions.countPositionsByAccount).not.toHaveBeenCalled();
    expect(db.account.update).toHaveBeenCalledTimes(2);
  });

  it('conta de outro tipo muda de tipo sem consultar as posições', async () => {
    db.account.findUnique.mockResolvedValue({ type: 'checking', source: 'manual' });

    await service.update('user-1', 'a1', { type: 'savings' });

    expect(positions.countPositionsByAccount).not.toHaveBeenCalled();
  });
});
