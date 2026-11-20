jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    transaction: { findMany: jest.fn(), create: jest.fn() },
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

  // No cartao conectado, limite e vencimento vem do banco: o usuario nao os sobrescreve.
  it('cartão conectado ao banco não aceita editar ciclo nem limite', async () => {
    db.account.findUnique.mockResolvedValue({ source: 'open_finance', type: 'credit_card' });
    db.account.update.mockResolvedValue(record({ source: 'open_finance' }));

    await service.update('user-1', 'acc-1', { name: 'Novo', closingDay: 5, dueDay: 12, creditLimit: 1 } as never);

    const data = db.account.update.mock.calls[0][0].data;
    expect(data.name).toBe('Novo');
    expect(data.closingDay).toBeUndefined();
    expect(data.dueDay).toBeUndefined();
    expect(data.creditLimit).toBeUndefined();
  });
});
