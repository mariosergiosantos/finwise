jest.mock('../../lib/prisma', () => ({
  prisma: {
    investment: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    financing: { upsert: jest.fn(), deleteMany: jest.fn(), updateMany: jest.fn() },
  },
}));

import type { PluggyInvestment, PluggyLoan } from '../../lib/pluggy.client';
import { prisma } from '../../lib/prisma';
import { LocalPositionsGateway } from './open-finance.positions.service';

const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;

const investment: PluggyInvestment = {
  id: 'inv-1',
  name: 'CDB Banco X',
  type: 'FIXED_INCOME',
  subtype: 'CDB',
  status: 'ACTIVE',
  balance: 2000,
  amountOriginal: 1000,
  issuer: 'Banco X',
  issueDate: '2025-01-10T00:00:00.000Z',
  dueDate: '2030-07-19T00:00:00.000Z',
};

const loan: PluggyLoan = {
  id: 'loan-1',
  productName: 'Financiamento Veiculo',
  kind: 'FINANCING',
  type: 'FINANCIAMENTO_AQUISICAO_BENS_VEICULOS_AUTOMOTORES',
  contractAmount: 50000,
  contractDate: '2024-01-15T00:00:00.000Z',
  dueDate: '2028-01-15T00:00:00.000Z',
  installments: { totalNumberOfInstallments: 48, paidInstallments: 20, dueInstallments: 28 },
  payments: { contractOutstandingBalance: 25000, releases: [] },
};

const gateway = new LocalPositionsGateway();

beforeEach(() => jest.clearAllMocks());

describe('LocalPositionsGateway.syncPositions', () => {
  it('grava posição nova com source open_finance, connectionId e sharedWithFamily false', async () => {
    await gateway.syncPositions('user-1', 'conn-1', 'Nubank', [investment], [loan]);

    const call = db.investment.upsert.mock.calls[0][0];
    expect(call.where).toEqual({ externalId: 'inv-1' });
    expect(call.create).toMatchObject({
      userId: 'user-1',
      connectionId: 'conn-1',
      source: 'open_finance',
      sharedWithFamily: false,
      externalId: 'inv-1',
      institution: 'Nubank',
      name: 'CDB Banco X',
    });
    expect(call.create.startDate).toEqual(new Date('2025-01-10'));
    expect(call.create.endDate).toEqual(new Date('2030-07-19'));
    expect(db.financing.upsert.mock.calls[0][0].create).toMatchObject({
      userId: 'user-1',
      connectionId: 'conn-1',
      source: 'open_finance',
      externalId: 'loan-1',
      type: 'vehicle',
    });
  });

  it('sync repetido usa upsert pelo externalId e não reescreve dono, origem nem compartilhamento', async () => {
    await gateway.syncPositions('user-1', 'conn-1', 'Nubank', [investment], [loan]);
    await gateway.syncPositions('user-1', 'conn-1', 'Nubank', [investment], [loan]);

    expect(db.investment.upsert).toHaveBeenCalledTimes(2);
    for (const [{ where, update }] of db.investment.upsert.mock.calls) {
      expect(where).toEqual({ externalId: 'inv-1' });
      expect(update).not.toHaveProperty('userId');
      expect(update).not.toHaveProperty('source');
      expect(update).not.toHaveProperty('sharedWithFamily');
      expect(update.lastSyncedAt).toBeInstanceOf(Date);
    }
  });

  it('grava accountId só em investimentos, nunca em financiamentos', async () => {
    await gateway.syncPositions('user-1', 'conn-1', 'Nubank', [investment], [loan], 'inst-1', 'acc-invest');

    const inv = db.investment.upsert.mock.calls[0][0];
    const fin = db.financing.upsert.mock.calls[0][0];
    expect(inv.create).toMatchObject({ institutionId: 'inst-1', accountId: 'acc-invest' });
    expect(inv.update).toMatchObject({ institutionId: 'inst-1', accountId: 'acc-invest' });
    expect(fin.create).toMatchObject({ institutionId: 'inst-1' });
    expect(fin.create).not.toHaveProperty('accountId');
    expect(fin.update).not.toHaveProperty('accountId');
  });

  it('sem startDate cria com o dia de hoje em Brasília (não o dia UTC) e não mexe na data ao atualizar', async () => {
    jest.useFakeTimers({ now: new Date('2026-11-19T00:30:00Z') }); // 18/11 21h30 em Brasília
    const { issueDate: _issueDate, ...withoutDate } = investment;

    try {
      await gateway.syncPositions('user-1', 'conn-1', 'Nubank', [withoutDate as PluggyInvestment], []);
    } finally {
      jest.useRealTimers();
    }

    const call = db.investment.upsert.mock.calls[0][0];
    expect(call.create.startDate).toEqual(new Date('2026-11-18'));
    expect(call.update).not.toHaveProperty('startDate');
  });
});

describe('LocalPositionsGateway.detachPositions', () => {
  it('converte em manual: source manual, connectionId null, externalId null', async () => {
    await gateway.detachPositions('user-1', 'conn-1');

    const expected = {
      where: { userId: 'user-1', connectionId: 'conn-1', source: 'open_finance' },
      data: { source: 'manual', connectionId: null, externalId: null },
    };
    expect(db.investment.updateMany).toHaveBeenCalledWith(expected);
    expect(db.financing.updateMany).toHaveBeenCalledWith(expected);
  });
});

describe('LocalPositionsGateway.deletePositions', () => {
  it('remove só source open_finance da conexão do usuário', async () => {
    await gateway.deletePositions('user-1', 'conn-1');

    const where = { userId: 'user-1', connectionId: 'conn-1', source: 'open_finance' };
    expect(db.investment.deleteMany).toHaveBeenCalledWith({ where });
    expect(db.financing.deleteMany).toHaveBeenCalledWith({ where });
  });
});

describe('LocalPositionsGateway.countPositionsByAccount', () => {
  it('conta posições de qualquer status da conta do usuário', async () => {
    db.investment.count.mockResolvedValue(3);

    await expect(gateway.countPositionsByAccount('user-1', 'acc-1')).resolves.toBe(3);
    expect(db.investment.count).toHaveBeenCalledWith({ where: { userId: 'user-1', accountId: 'acc-1' } });
  });
});
