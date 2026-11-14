jest.mock('../../lib/prisma', () => ({
  prisma: {
    userSubscription: { findUnique: jest.fn(), deleteMany: jest.fn() },
    checkoutSession: { findMany: jest.fn(), deleteMany: jest.fn() },
    invoice: { findMany: jest.fn(), deleteMany: jest.fn() },
    couponRedemption: { findMany: jest.fn(), deleteMany: jest.fn() },
    familyMember: { findUnique: jest.fn(), deleteMany: jest.fn() },
    familyGroup: { findUnique: jest.fn(), deleteMany: jest.fn() },
    paymentEvent: { deleteMany: jest.fn() },
    $transaction: jest.fn((operations: Promise<unknown>[]) => Promise.all(operations)),
  },
}));

const cancelProviderSubscription = jest.fn();
jest.mock('../../lib/payments/provider-factory', () => ({
  getPaymentProvider: () => ({ cancelSubscription: cancelProviderSubscription }),
}));

const invalidateCache = jest.fn();
const notifyImpactedUsers = jest.fn();
jest.mock('../billing/billing.service', () => ({
  billingService: {
    invalidateCache: (...args: unknown[]) => invalidateCache(...args),
    notifyImpactedUsers: (...args: unknown[]) => notifyImpactedUsers(...args),
  },
}));

import { SubscriptionNotFoundError } from '../../lib/payments/payment-provider.interface';
import { prisma } from '../../lib/prisma';
import { UserDataService } from './user-data.service';

const service = new UserDataService();
const db = prisma as unknown as Record<string, Record<string, jest.Mock>>;

beforeEach(() => {
  jest.clearAllMocks();
  db.userSubscription.findUnique.mockResolvedValue({ providerSubscriptionId: 'sub_123' });
  db.familyGroup.findUnique.mockResolvedValue({ members: [{ userId: 'm1' }, { userId: 'm2' }] });
  for (const table of ['couponRedemption', 'checkoutSession', 'familyMember', 'familyGroup', 'userSubscription']) {
    db[table].deleteMany.mockResolvedValue({ count: 1 });
  }
  cancelProviderSubscription.mockResolvedValue(undefined);
});

describe('UserDataService.export', () => {
  it('traz assinatura, cobrança, cupons e família do usuário; dos convidados só o estado do convite', async () => {
    db.userSubscription.findUnique.mockResolvedValue({ planId: 'p', plan: { type: 'PRO', name: 'Pro' } });
    db.checkoutSession.findMany.mockResolvedValue([{ id: 'c1' }]);
    db.invoice.findMany.mockResolvedValue([{ id: 'i1' }]);
    db.couponRedemption.findMany.mockResolvedValue([{ id: 'r1', coupon: { code: 'PROMO10' } }]);
    db.familyMember.findUnique.mockResolvedValue(null);
    db.familyGroup.findUnique.mockResolvedValue({ id: 'g1', members: [{ status: 'ACTIVE', invitedAt: 'x', joinedAt: 'y' }] });

    const data = await service.export('user-1');

    expect(data.invoices).toEqual([{ id: 'i1' }]);
    expect(data.couponRedemptions[0].coupon.code).toBe('PROMO10');
    expect(db.familyGroup.findUnique).toHaveBeenCalledWith({
      where: { ownerId: 'user-1' },
      include: { members: { select: { status: true, invitedAt: true, joinedAt: true } } },
    });
    for (const table of ['checkoutSession', 'invoice', 'couponRedemption']) {
      expect(db[table].findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
    }
  });
});

describe('UserDataService.cancelSubscription', () => {
  it('cancela no gateway na hora (não no fim do período) quando há assinatura vinculada', async () => {
    expect(await service.cancelSubscription('user-1')).toEqual({ cancelled: true });
    expect(cancelProviderSubscription).toHaveBeenCalledWith('sub_123', false);
  });

  it('sem assinatura no gateway não faz nada (plano grátis, teste ou concedido pelo suporte)', async () => {
    db.userSubscription.findUnique.mockResolvedValueOnce({ providerSubscriptionId: null });
    expect(await service.cancelSubscription('user-1')).toEqual({ cancelled: false });

    db.userSubscription.findUnique.mockResolvedValueOnce(null);
    expect(await service.cancelSubscription('user-1')).toEqual({ cancelled: false });
    expect(cancelProviderSubscription).not.toHaveBeenCalled();
  });

  it('assinatura que o gateway já não conhece conta como cancelada', async () => {
    cancelProviderSubscription.mockRejectedValue(new SubscriptionNotFoundError('sub_123'));

    expect(await service.cancelSubscription('user-1')).toEqual({ cancelled: true });
  });

  it('qualquer outra falha do gateway sobe, para a cobrança não ficar ativa sem ninguém saber', async () => {
    cancelProviderSubscription.mockRejectedValue(new Error('gateway fora do ar'));

    await expect(service.cancelSubscription('user-1')).rejects.toThrow('gateway fora do ar');
  });
});

describe('UserDataService.purge', () => {
  it('cancela a cobrança antes de apagar e apaga só o que é dele', async () => {
    const order: string[] = [];
    cancelProviderSubscription.mockImplementation(async () => { order.push('cancel'); });
    db.couponRedemption.deleteMany.mockImplementation(async () => { order.push('delete'); return { count: 1 }; });

    const result = await service.purge('user-1');

    expect(order).toEqual(['cancel', 'delete']);
    expect(result).toEqual({ couponRedemptions: 1, checkoutSessions: 1, familyMemberships: 1, familyGroups: 1, subscriptions: 1 });
    expect(db.familyGroup.deleteMany).toHaveBeenCalledWith({ where: { ownerId: 'user-1' } });
    expect(db.userSubscription.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('retém faturas e eventos do gateway (guarda legal): nunca os apaga', async () => {
    await service.purge('user-1');

    expect(db.invoice.deleteMany).not.toHaveBeenCalled();
    expect(db.paymentEvent.deleteMany).not.toHaveBeenCalled();
  });

  it('se o gateway falha, nada é apagado', async () => {
    cancelProviderSubscription.mockRejectedValue(new Error('gateway fora do ar'));

    await expect(service.purge('user-1')).rejects.toThrow('gateway fora do ar');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(db.userSubscription.deleteMany).not.toHaveBeenCalled();
  });

  it('invalida o plano em cache do usuário e avisa quem estava no grupo dele', async () => {
    await service.purge('user-1');

    expect(invalidateCache).toHaveBeenCalledWith('user-1');
    expect(notifyImpactedUsers).toHaveBeenCalledWith(['m1', 'm2'], 'account-deleted');
  });

  it('sem grupo e sem assinatura paga, elimina o resto e não avisa ninguém', async () => {
    db.userSubscription.findUnique.mockResolvedValue(null);
    db.familyGroup.findUnique.mockResolvedValue(null);

    await service.purge('user-1');

    expect(notifyImpactedUsers).toHaveBeenCalledWith([], 'account-deleted');
  });
});
