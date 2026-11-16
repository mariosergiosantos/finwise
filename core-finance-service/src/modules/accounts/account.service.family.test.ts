jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn(), findUnique: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    transaction: { findMany: jest.fn() },
    creditCardBill: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertInstitutionOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

import type { DataScope } from '../../lib/data-scope';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { prisma } from '../../lib/prisma';

const INSTITUTION_ID = '33333333-3333-4333-8333-333333333333';
import { AccountService } from './account.service';

const service = new AccountService();
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
const member: DataScope = { requesterId: 'me', mode: 'member', sharedOwnerIds: ['partner'], includeOwn: false };

function account(overrides: Record<string, unknown>) {
  return {
    id: 'a1',
    userId: 'me',
    name: 'Conta',
    type: 'checking',
    institutionName: null,
    color: null,
    initialBalance: '0',
    sharedWithFamily: false,
    archivedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => jest.resetAllMocks());

describe('AccountService (visão familiar)', () => {
  it('lista contas proprias e as compartilhadas dos outros membros', async () => {
    (prisma.account.findMany as jest.Mock).mockResolvedValue([]);

    await service.list(family, false);

    expect(prisma.account.findMany).toHaveBeenCalledWith({
      where: {
        OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }],
        archivedAt: null,
      },
      include: expect.any(Object),
      orderBy: { name: 'asc' },
    });
  });

  it('consolida o saldo das contas visiveis do membro selecionado', async () => {
    (prisma.account.findMany as jest.Mock).mockResolvedValue([
      account({ id: 'shared', userId: 'partner', initialBalance: '100', sharedWithFamily: true }),
    ]);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
      { accountId: 'shared', type: 'expense', amount: '40' },
    ]);

    const summary = await service.getSummary(member);

    expect(prisma.account.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: { in: ['partner'] }, sharedWithFamily: true, archivedAt: null },
    }));
    expect(prisma.transaction.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: { in: ['partner'] }, status: 'confirmed', accountId: { in: ['shared'] } },
    }));
    expect(summary.totalBalance).toBe(60);
  });

  it('cartao compartilhado de outro membro entra na divida e busca faturas no escopo familiar', async () => {
    (prisma.account.findMany as jest.Mock).mockResolvedValue([
      account({ id: 'own', initialBalance: '500' }),
      account({ id: 'card', userId: 'partner', type: 'credit_card', source: 'open_finance', providerBalance: '300', sharedWithFamily: true }),
    ]);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.creditCardBill.findMany as jest.Mock).mockResolvedValue([]);

    const summary = await service.getSummary(family);

    expect(summary.totalBalance).toBe(500);
    expect(summary.creditCardDebt).toBe(300);
    expect(prisma.creditCardBill.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: { in: ['me', 'partner'] }, accountId: { in: ['card'] } },
    }));
  });

  it('persiste a flag de compartilhamento ao criar e atualizar', async () => {
    (billingFeatureGateClient.getFeatureLimit as jest.Mock).mockResolvedValue(null);
    (prisma.account.create as jest.Mock).mockResolvedValue(account({ sharedWithFamily: true }));
    (prisma.account.update as jest.Mock).mockResolvedValue(account({ sharedWithFamily: false }));

    await service.create('me', { name: 'Casa', institutionId: INSTITUTION_ID, sharedWithFamily: true });
    await service.update('me', 'a1', { sharedWithFamily: false });

    expect(prisma.account.create).toHaveBeenCalledWith({ include: expect.any(Object), data: expect.objectContaining({ sharedWithFamily: true }) });
    expect(prisma.account.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { sharedWithFamily: false },
    }));
  });
});
