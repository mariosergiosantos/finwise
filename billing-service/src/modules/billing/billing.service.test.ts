jest.mock('../../lib/prisma', () => ({
  prisma: {
    plan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
    },
    userSubscription: {
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
    },
    familyGroup: {
      findUnique: jest.fn(),
      create: jest.fn(),
      upsert: jest.fn(),
    },
    familyMember: {
      count: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    coupon: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    couponRedemption: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    promotion: {
      update: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

jest.mock('../../lib/events', () => ({
  publishPlanUpdated: jest.fn(),
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserByEmail: jest.fn(),
  getInternalUsersByIds: jest.fn().mockResolvedValue([]),
}));

jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../lib/payments/provider-factory', () => ({
  getPaymentProvider: jest.fn(),
}));

import { DiscountType, FamilyMemberStatus, PlanType, PromotionStatus, SubscriptionStatus } from '@prisma/client';
import { getInternalUserByEmail, getInternalUsersByIds } from '../../lib/auth-service.client';
import { notifyUser } from '../../lib/notify-user';
import { publishPlanUpdated } from '../../lib/events';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';
import { getPaymentProvider } from '../../lib/payments/provider-factory';
import { SubscriptionNotFoundError } from '../../lib/payments/payment-provider.interface';
import { BillingService } from './billing.service';

/** count() responde o tamanho do grupo do dono e, para a checagem de "dono de outro grupo", 0 por padrao. */
function mockFamilyCounts(groupSize: number, ownedGroupMembers = 0) {
  (prisma.familyMember.count as jest.Mock).mockImplementation(async ({ where }) => (
    where.familyGroup ? ownedGroupMembers : groupSize
  ));
}

/** findUnique({ userId }): o convidante ('owner-1') e o convidado tem respostas separadas. */
function mockMemberships(inviteeMemberships: unknown[], inviterMembership: unknown = null) {
  const queue = [...inviteeMemberships];
  (prisma.familyMember.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
    where.userId === 'owner-1' ? inviterMembership : queue.shift() ?? null
  ));
}

describe('BillingService', () => {
  const service = new BillingService();

  beforeEach(() => {
    jest.restoreAllMocks();
    jest.resetAllMocks();
    (redis.get as jest.Mock).mockResolvedValue(null);
    (redis.set as jest.Mock).mockResolvedValue('OK');
    (redis.del as jest.Mock).mockResolvedValue(1);
    (prisma.userSubscription.updateMany as jest.Mock).mockResolvedValue({ count: 1 });
  });

  it('maps active plans with numeric prices', async () => {
    (prisma.plan.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'plan-free',
        name: 'Gratuito',
        type: PlanType.FREE,
        price: { valueOf: () => 0 },
        description: null,
        features: [{ feature: { key: 'transactions_per_month' }, limit: 50 }],
      },
    ]);

    await expect(service.listPlans()).resolves.toMatchObject([
      {
        id: 'plan-free',
        name: 'Gratuito',
        type: PlanType.FREE,
        price: 0,
        description: null,
        features: [{ featureKey: 'transactions_per_month', limit: 50 }],
      },
    ]);
  });

  it('activates trial and publishes updates for impacted users', async () => {
    (prisma.userSubscription.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        providerSubscriptionId: null,
        plan: { type: PlanType.FREE },
      })
      .mockResolvedValueOnce({
        userId: 'owner-1',
        hadTrial: true,
        status: SubscriptionStatus.TRIAL,
        trialEndsAt: new Date(Date.now() + 2 * 86_400_000),
        plan: {
          type: PlanType.PRO,
          name: 'Pro',
          features: [{ feature: { key: 'ai_categorization' }, limit: null }],
        },
      });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: true,
    });
    (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});
    (prisma.familyGroup.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        id: 'family-group',
        ownerId: 'owner-1',
        members: [{ userId: 'member-1' }],
      })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.activateTrial('owner-1');

    expect(result.success).toBe(true);
    expect(prisma.userSubscription.updateMany).toHaveBeenCalledWith({
      where: { userId: 'owner-1', hadTrial: false },
      data: expect.objectContaining({
        status: SubscriptionStatus.TRIAL,
        hadTrial: true,
      }),
    });
    expect(publishPlanUpdated).toHaveBeenCalledWith({
      userId: 'owner-1',
      newPlanType: PlanType.PRO,
    });
  });

  it('sends a trial-started e-mail after activating trial', async () => {
    jest.spyOn(service as any, 'getImpactedUsersForOwner').mockResolvedValue(['owner-1']);
    jest.spyOn(service as any, 'notifyImpactedUsers').mockResolvedValue(undefined);
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'owner-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      providerSubscriptionId: null,
      plan: { type: PlanType.FREE },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', type: PlanType.PRO, isActive: true });

    const result = await service.activateTrial('owner-1');

    expect(result.success).toBe(true);
    expect(notifyUser).toHaveBeenCalledWith(
      'owner-1',
      expect.objectContaining({
        templateKey: 'trial-started',
        idempotencyKey: 'trial-started:owner-1',
      }),
    );
  });

  it('creates or reuses a removed family membership when inviting by email', async () => {
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({
      planType: PlanType.FAMILY,
      effectivePlanType: PlanType.FAMILY,
      planName: 'Família',
      status: SubscriptionStatus.ACTIVE,
      features: [],
      hadTrial: true,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: true,
    });
    (getInternalUserByEmail as jest.Mock).mockResolvedValue({
      id: 'user-2',
      email: 'guest@example.com',
      deletedAt: null,
    });
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
    mockFamilyCounts(1);
    mockMemberships([{
      id: 'member-1',
      familyGroupId: 'group-old',
      userId: 'user-2',
      status: FamilyMemberStatus.REMOVED,
    }]);
    (prisma.familyMember.update as jest.Mock).mockResolvedValue({
      id: 'member-1',
      familyGroupId: 'group-1',
      userId: 'user-2',
      status: FamilyMemberStatus.PENDING,
      invitedAt: new Date('2026-09-22T10:00:00.000Z'),
    });
    (getInternalUsersByIds as jest.Mock).mockResolvedValueOnce([
      { id: 'owner-1', email: 'owner@example.com', displayName: 'Dona' },
    ]);

    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: true,
      memberId: 'member-1',
    });

    expect(notifyUser).toHaveBeenCalledWith('user-2', expect.objectContaining({
      templateKey: 'family-invite',
      templateData: { ownerName: 'Dona' },
      idempotencyKey: 'family-invite:member-1:2026-09-22T10:00:00.000Z',
    }));

    expect(prisma.familyMember.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: expect.objectContaining({
        familyGroupId: 'group-1',
        status: FamilyMemberStatus.PENDING,
      }),
    });
    expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      create: { ownerId: 'owner-1', maxMembers: 4 },
      update: { maxMembers: 4 },
    });
  });

  it('rejects trial activation when the user already consumed it', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: true,
      status: SubscriptionStatus.ACTIVE,
    });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'O período de trial já foi utilizado.',
    });
  });

  it('rejects trial activation when the subscription is linked to a payment gateway (I1)', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      providerSubscriptionId: 'sub_gateway_123',
      plan: { type: PlanType.FREE },
    });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'Você já tem um plano pago ativo.',
    });
    expect(prisma.userSubscription.updateMany).not.toHaveBeenCalled();
    expect(prisma.userSubscription.update).not.toHaveBeenCalled();
  });

  it('rejects trial activation when the current plan is already paid, even without a linked provider (I1)', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      providerSubscriptionId: null,
      plan: { type: PlanType.PRO },
    });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'Você já tem um plano pago ativo.',
    });
    expect(prisma.userSubscription.updateMany).not.toHaveBeenCalled();
    expect(prisma.userSubscription.update).not.toHaveBeenCalled();
  });

  it('closes the hadTrial race with an atomic claim: a concurrent trial leaves the update unmatched', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      providerSubscriptionId: null,
      plan: { type: PlanType.FREE },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', type: PlanType.PRO, isActive: true, name: 'Pro' });
    (prisma.userSubscription.updateMany as jest.Mock).mockResolvedValue({ count: 0 });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'O período de trial já foi utilizado.',
    });
  });

  it('updates current plan, ensures family group and publishes affected users', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-family',
      type: PlanType.FAMILY,
      isActive: true,
    });
    (prisma.userSubscription.findUnique as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        plan: {
          type: PlanType.FAMILY,
          name: 'Família',
          features: [{ feature: { key: 'family_members' }, limit: 4 }],
        },
      })
      .mockResolvedValueOnce({
        userId: 'member-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        plan: {
          type: PlanType.FREE,
          name: 'Gratuito',
          features: [{ feature: { key: 'transactions_per_month' }, limit: 50 }],
        },
      })
      .mockResolvedValueOnce({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        plan: {
          type: PlanType.FAMILY,
          name: 'Família',
          features: [{ feature: { key: 'family_members' }, limit: 4 }],
        },
      })
      .mockResolvedValueOnce({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        plan: {
          type: PlanType.FAMILY,
          name: 'Família',
          features: [{ feature: { key: 'family_members' }, limit: 4 }],
        },
      });
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({});
    (prisma.familyGroup.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        id: 'group-1',
        ownerId: 'owner-1',
        members: [{ userId: 'member-1' }],
      })
      .mockResolvedValueOnce({ id: 'group-1' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'group-1' });
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      userId: 'member-1',
      status: FamilyMemberStatus.ACTIVE,
      familyGroupId: 'group-1',
      familyGroup: { ownerId: 'owner-1' },
    });

    const result = await service.updateCurrentPlan('owner-1', PlanType.FAMILY);

    expect('userResponse' in result).toBe(true);
    expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      create: { ownerId: 'owner-1', maxMembers: 4 },
      update: { maxMembers: 4 },
    });
    expect(publishPlanUpdated).toHaveBeenCalledWith({
      userId: 'member-1',
      newPlanType: PlanType.FAMILY,
    });
  });

  it('sends a plan-changed e-mail with direction upgrade when moving from FREE to PRO', async () => {
    jest.spyOn(service as any, 'getImpactedUsersForOwner').mockResolvedValue(['user-1']);
    jest.spyOn(service as any, 'notifyImpactedUsers').mockResolvedValue(undefined);
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({} as any);
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: true,
      name: 'Pro',
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      plan: { type: PlanType.FREE, name: 'Gratuito' },
    });
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});

    await service.updateCurrentPlan('user-1', PlanType.PRO);

    expect(notifyUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        templateKey: 'plan-changed',
        templateData: expect.objectContaining({
          previousPlanName: 'Gratuito',
          newPlanName: 'Pro',
          direction: 'upgrade',
        }),
      }),
    );
  });

  it('sends a plan-changed e-mail with direction downgrade when moving from PRO to FREE', async () => {
    jest.spyOn(service as any, 'getImpactedUsersForOwner').mockResolvedValue(['user-1']);
    jest.spyOn(service as any, 'notifyImpactedUsers').mockResolvedValue(undefined);
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({} as any);
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-free',
      type: PlanType.FREE,
      isActive: true,
      name: 'Gratuito',
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      plan: { type: PlanType.PRO, name: 'Pro' },
    });
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});

    await service.updateCurrentPlan('user-1', PlanType.FREE);

    expect(notifyUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        templateKey: 'plan-changed',
        templateData: expect.objectContaining({ direction: 'downgrade' }),
      }),
    );
  });

  it('does not send a plan-changed e-mail when the plan type does not actually change', async () => {
    jest.spyOn(service as any, 'getImpactedUsersForOwner').mockResolvedValue(['user-1']);
    jest.spyOn(service as any, 'notifyImpactedUsers').mockResolvedValue(undefined);
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({} as any);
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: true,
      name: 'Pro',
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      plan: { type: PlanType.PRO, name: 'Pro' },
    });
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});

    await service.updateCurrentPlan('user-1', PlanType.PRO);

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('returns planNotFound when the selected plan is inactive', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: false,
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.updateCurrentPlan('user-1', PlanType.PRO)).resolves.toEqual({
      planNotFound: true,
    });
  });

  it('accepts a family invite and publishes the resulting effective plan', async () => {
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({
      id: 'member-1',
      userId: 'member-user',
      status: FamilyMemberStatus.PENDING,
    });
    (prisma.familyMember.update as jest.Mock).mockResolvedValue({});
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'member-user',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      trialEndsAt: null,
      plan: {
        type: PlanType.FREE,
        name: 'Gratuito',
        features: [{ feature: { key: 'transactions_per_month' }, limit: 50 }],
      },
    });
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      userId: 'member-user',
      status: FamilyMemberStatus.ACTIVE,
      familyGroupId: 'group-1',
      familyGroup: { ownerId: 'owner-1' },
    });
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.acceptFamilyInvite('member-user', 'member-1')).resolves.toEqual({
      success: true,
    });

    expect(prisma.familyMember.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: expect.objectContaining({ status: FamilyMemberStatus.ACTIVE }),
    });
    expect(publishPlanUpdated).toHaveBeenCalled();
  });

  it('notifies the owner, the active members and extra users of a family group', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ ownerId: 'owner-1' });
    const impacted = jest.spyOn(service, 'getImpactedUsersForOwner').mockResolvedValue(['owner-1', 'member-a']);
    const notify = jest.spyOn(service, 'notifyImpactedUsers').mockResolvedValue();

    await service.notifyFamilyGroup('group-1', ['member-b']);

    expect(impacted).toHaveBeenCalledWith('owner-1');
    expect(notify).toHaveBeenCalledWith(['member-b', 'owner-1', 'member-a'], undefined);
    impacted.mockRestore();
    notify.mockRestore();
  });

  it('notifies only the extra users when the family group no longer exists', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    const notify = jest.spyOn(service, 'notifyImpactedUsers').mockResolvedValue();

    await service.notifyFamilyGroup('group-1', ['member-b']);

    expect(notify).toHaveBeenCalledWith(['member-b']);
    notify.mockRestore();
  });

  it('removes a family member and publishes the fallback plan', async () => {
    (prisma.familyGroup.findUnique as jest.Mock)
      .mockResolvedValueOnce({ id: 'group-1', ownerId: 'owner-1' })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({
      id: 'member-1',
      userId: 'member-user',
      familyGroupId: 'group-1',
    });
    (prisma.familyMember.update as jest.Mock).mockResolvedValue({});
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.removeFamilyMember('owner-1', 'member-1')).resolves.toEqual({
      success: true,
    });

    expect(publishPlanUpdated).toHaveBeenCalledWith({
      userId: 'member-user',
      newPlanType: PlanType.FREE,
    });
  });

  it('applies a percentage coupon using the effective plan price snapshot', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'subscription-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: {
        id: 'plan-pro',
        price: { valueOf: () => 29.9 },
      },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: 5,
      currentUses: 1,
      restrictedToUserId: null,
      expiresAt: null,
      promotionId: 'promotion-1',
      promotion: {
        id: 'promotion-1',
        name: '20% OFF',
        status: PromotionStatus.ACTIVE,
        startsAt: new Date(Date.now() - 1_000),
        expiresAt: null,
        applicablePlanId: 'plan-pro',
        maxRedemptions: 10,
        currentRedemptions: 2,
        discountType: DiscountType.PERCENTAGE,
        discountValue: { valueOf: () => 20 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
    (prisma.coupon.update as jest.Mock).mockResolvedValue({});
    (prisma.promotion.update as jest.Mock).mockResolvedValue({});

    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: true,
      couponCode: 'SAVE20',
      promotionName: '20% OFF',
      discountAmount: 5.98,
    });

    expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
      data: {
        couponId: 'coupon-1',
        userId: 'user-1',
        subscriptionId: 'subscription-1',
        discountAmount: 5.98,
      },
    });
  });

  it('AUTH-08: resgate simultaneo do mesmo cupom (P2002 na unicidade) vira "ja utilizado", nao 500', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'subscription-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: 5,
      currentUses: 1,
      restrictedToUserId: null,
      expiresAt: null,
      promotionId: 'promotion-1',
      promotion: {
        id: 'promotion-1',
        name: '20% OFF',
        status: PromotionStatus.ACTIVE,
        startsAt: new Date(Date.now() - 1_000),
        expiresAt: null,
        applicablePlanId: 'plan-pro',
        maxRedemptions: 10,
        currentRedemptions: 2,
        discountType: DiscountType.PERCENTAGE,
        discountValue: { valueOf: () => 20 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockRejectedValue({ code: 'P2002' });

    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Este cupom já foi utilizado por este usuário.',
      statusCode: 422,
    });
  });

  it('rejects a coupon already redeemed by the user', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'subscription-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: {
        id: 'plan-pro',
        price: { valueOf: () => 29.9 },
      },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      restrictedToUserId: null,
      expiresAt: null,
      promotionId: 'promotion-1',
      promotion: {
        id: 'promotion-1',
        name: '20% OFF',
        status: PromotionStatus.ACTIVE,
        startsAt: new Date(Date.now() - 1_000),
        expiresAt: null,
        applicablePlanId: null,
        maxRedemptions: null,
        currentRedemptions: 0,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue({
      id: 'redemption-1',
    });

    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Este cupom já foi utilizado por este usuário.',
      statusCode: 422,
    });
  });

  it('returns cached subscription info when the cached trial is still valid', async () => {
    const cached = {
      planType: PlanType.PRO,
      effectivePlanType: PlanType.PRO,
      planName: 'Pro',
      status: SubscriptionStatus.TRIAL,
      features: [{ featureKey: 'ai_categorization', limit: null }],
      hadTrial: true,
      trialEndsAt: new Date(Date.now() + 86_400_000).toISOString(),
      daysLeftInTrial: 1,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    };
    (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(cached));

    await expect(service.getSubscriptionInfo('user-1')).resolves.toEqual(cached);
    expect(prisma.userSubscription.findUnique).not.toHaveBeenCalled();
  });

  it('invalidates expired cached trials and refreshes from the database', async () => {
    (redis.get as jest.Mock).mockResolvedValue(JSON.stringify({
      planType: PlanType.PRO,
      effectivePlanType: PlanType.PRO,
      planName: 'Pro',
      status: SubscriptionStatus.TRIAL,
      features: [],
      hadTrial: true,
      trialEndsAt: new Date(Date.now() - 1_000).toISOString(),
      daysLeftInTrial: 0,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    }));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: true,
      status: SubscriptionStatus.ACTIVE,
      trialEndsAt: null,
      plan: {
        type: PlanType.PRO,
        name: 'Pro',
        features: [{ feature: { key: 'ai_categorization' }, limit: null }],
      },
    });
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.getSubscriptionInfo('user-1');

    expect(redis.del).toHaveBeenCalledWith('subscription:user-1');
    expect(result.effectivePlanType).toBe(PlanType.PRO);
  });

  it('checks feature access and limits from the effective subscription snapshot', async () => {
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({
      planType: PlanType.FAMILY,
      effectivePlanType: PlanType.FAMILY,
      planName: 'Família',
      status: SubscriptionStatus.ACTIVE,
      features: [
        { featureKey: 'ai_categorization', limit: null },
        { featureKey: 'family_members', limit: 4 },
      ],
      hadTrial: true,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: true,
    });

    await expect(service.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
    await expect(service.hasFeatureAccess('user-1', 'invoice_parsing')).resolves.toBe(false);
    await expect(service.getFeatureLimit('user-1', 'family_members')).resolves.toBe(4);
    await expect(service.getFeatureLimit('user-1', 'advanced_analytics')).resolves.toBeUndefined();
  });

  it('rejects trial activation when the subscription is missing or Pro is inactive', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValueOnce(null).mockResolvedValueOnce({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      providerSubscriptionId: null,
      plan: { type: PlanType.FREE },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', isActive: false });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'Assinatura não encontrada.',
    });

    await expect(service.activateTrial('user-1')).resolves.toEqual({
      success: false,
      reason: 'Plano Pro não disponível.',
    });
  });

  it('rejects family invite when the owner is not on FAMILY, the invitee is the owner, or the group is full', async () => {
    jest.spyOn(service, 'getSubscriptionInfo')
      .mockResolvedValueOnce({
        planType: PlanType.PRO,
        effectivePlanType: PlanType.PRO,
        planName: 'Pro',
        status: SubscriptionStatus.ACTIVE,
        features: [],
        hadTrial: true,
        trialEndsAt: null,
        daysLeftInTrial: null,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      })
      .mockResolvedValueOnce({
        planType: PlanType.FAMILY,
        effectivePlanType: PlanType.FAMILY,
        planName: 'Família',
        status: SubscriptionStatus.ACTIVE,
        features: [],
        hadTrial: true,
        trialEndsAt: null,
        daysLeftInTrial: null,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: true,
      })
      .mockResolvedValueOnce({
        planType: PlanType.FAMILY,
        effectivePlanType: PlanType.FAMILY,
        planName: 'Família',
        status: SubscriptionStatus.ACTIVE,
        features: [],
        hadTrial: true,
        trialEndsAt: null,
        daysLeftInTrial: null,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: true,
      });
    (getInternalUserByEmail as jest.Mock)
      .mockResolvedValueOnce({ id: 'owner-1', email: 'owner@example.com', deletedAt: null })
      .mockResolvedValueOnce({ id: 'user-2', email: 'guest@example.com', deletedAt: null });
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
    mockFamilyCounts(3);

    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'É necessário o plano Família para convidar membros.',
    });

    await expect(service.inviteFamilyMember('owner-1', 'owner@example.com')).resolves.toEqual({
      success: false,
      reason: 'Você não pode se convidar.',
    });

    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'Limite de 4 membros atingido.',
    });
  });

  it('rejects family invite when the user already belongs to the same or another active group', async () => {
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({
      planType: PlanType.FAMILY,
      effectivePlanType: PlanType.FAMILY,
      planName: 'Família',
      status: SubscriptionStatus.ACTIVE,
      features: [],
      hadTrial: true,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: true,
    });
    (getInternalUserByEmail as jest.Mock).mockResolvedValue({
      id: 'user-2',
      email: 'guest@example.com',
      deletedAt: null,
    });
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
    mockFamilyCounts(1);
    mockMemberships([
      {
        id: 'member-1',
        familyGroupId: 'group-1',
        userId: 'user-2',
        status: FamilyMemberStatus.ACTIVE,
      },
      {
        id: 'member-2',
        familyGroupId: 'group-2',
        userId: 'user-2',
        status: FamilyMemberStatus.PENDING,
      },
    ]);

    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'Usuário já está no seu grupo familiar.',
    });

    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'Usuário já pertence a outro grupo familiar.',
    });
  });

  it('blocks joining two family groups at once', async () => {
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({
      planType: PlanType.FAMILY,
      effectivePlanType: PlanType.FAMILY,
      planName: 'Família',
      status: SubscriptionStatus.ACTIVE,
      features: [],
      hadTrial: true,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: true,
    });
    (getInternalUserByEmail as jest.Mock).mockResolvedValue({ id: 'user-2', email: 'guest@example.com', deletedAt: null });

    // Convidante e membro ativo de outro grupo.
    mockMemberships([], { id: 'm-x', status: FamilyMemberStatus.ACTIVE });
    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'Saia do grupo familiar do qual você participa antes de convidar pessoas.',
    });

    // Convidado e dono de um grupo com membros.
    mockMemberships([]);
    mockFamilyCounts(1, 2);
    await expect(service.inviteFamilyMember('owner-1', 'guest@example.com')).resolves.toEqual({
      success: false,
      reason: 'Esta pessoa já é dona de outro grupo familiar.',
    });

    // Quem aceita tambem nao pode ser dono de um grupo com membros.
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({ id: 'member-1', familyGroupId: 'group-1' });
    await expect(service.acceptFamilyInvite('user-2', 'member-1')).resolves.toMatchObject({ success: false });
    expect(prisma.familyMember.update).not.toHaveBeenCalled();
  });

  it('notifies owner, active members and extra users through a single propagation rule', async () => {
    const impacted = jest.spyOn(service, 'getImpactedUsersForOwner').mockResolvedValue(['owner-1', 'member-a']);
    const notify = jest.spyOn(service, 'notifyImpactedUsers').mockResolvedValue();

    await service.notifyOwnerAndFamily('owner-1', { extraUserIds: ['member-b'], source: 'internal-admin' });

    expect(impacted).toHaveBeenCalledWith('owner-1');
    expect(notify).toHaveBeenCalledWith(['member-b', 'owner-1', 'member-a'], 'internal-admin');
  });

  it('publishes plan updates with the given source', async () => {
    jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({ effectivePlanType: PlanType.FREE } as never);

    await service.notifyImpactedUsers(['user-1', 'user-1'], 'internal-admin');

    expect(publishPlanUpdated).toHaveBeenCalledTimes(1);
    expect(publishPlanUpdated).toHaveBeenCalledWith({ userId: 'user-1', newPlanType: PlanType.FREE, source: 'internal-admin' });
  });

  it('rejects accepting an unknown family invite', async () => {
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.acceptFamilyInvite('member-user', 'member-1')).resolves.toEqual({
      success: false,
      reason: 'Convite não encontrado ou já processado.',
    });
  });

  it('rejects removing a family member when the group or member is missing', async () => {
    (prisma.familyGroup.findUnique as jest.Mock)
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: 'group-1', ownerId: 'owner-1' });
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.removeFamilyMember('owner-1', 'member-1')).resolves.toEqual({
      success: false,
      reason: 'Grupo familiar não encontrado.',
    });

    await expect(service.removeFamilyMember('owner-1', 'member-1')).resolves.toEqual({
      success: false,
      reason: 'Membro não encontrado no seu grupo.',
    });
  });

  it('rejects invalid coupon states and promo constraints', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
    const subscription = {
      id: 'subscription-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    };
    const baseCoupon = {
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      restrictedToUserId: null,
      expiresAt: null,
      promotionId: 'promotion-1',
      promotion: {
        id: 'promotion-1',
        name: 'Promo',
        status: PromotionStatus.ACTIVE,
        startsAt: new Date(Date.now() - 1_000),
        expiresAt: null,
        applicablePlanId: null,
        maxRedemptions: null,
        currentRedemptions: 0,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    };
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(subscription);
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce(null);
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Cupom inválido ou revogado.',
      statusCode: 404,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      promotion: { ...baseCoupon.promotion, status: PromotionStatus.DRAFT },
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'A promoção associada ao cupom não está ativa.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      promotion: { ...baseCoupon.promotion, startsAt: new Date(Date.now() + 1_000) },
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'A promoção ainda não iniciou.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      promotion: { ...baseCoupon.promotion, expiresAt: new Date(Date.now() - 1_000) },
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'A promoção associada ao cupom expirou.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      expiresAt: new Date(Date.now() - 1_000),
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Cupom expirado.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      restrictedToUserId: 'another-user',
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Este cupom é nominal.',
      statusCode: 403,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      maxUses: 1,
      currentUses: 1,
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Cupom sem usos disponíveis.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      promotion: { ...baseCoupon.promotion, maxRedemptions: 1, currentRedemptions: 1 },
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'A promoção atingiu o limite máximo de resgates.',
      statusCode: 422,
    });

    (prisma.coupon.findUnique as jest.Mock).mockResolvedValueOnce({
      ...baseCoupon,
      promotion: { ...baseCoupon.promotion, applicablePlanId: 'plan-family' },
    });
    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Cupom não aplicável ao plano atual.',
      statusCode: 422,
    });
  });

  it('returns missing subscription when applying a coupon without an active subscription', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.applyCoupon('user-1', 'save20')).resolves.toEqual({
      success: false,
      reason: 'Assinatura não encontrada.',
      statusCode: 404,
    });
  });

  it('falls back to FREE when an expired trial is refreshed from the database', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: true,
      status: SubscriptionStatus.TRIAL,
      trialEndsAt: new Date(Date.now() - 1_000),
      plan: {
        type: PlanType.PRO,
        name: 'Pro',
        features: [{ feature: { key: 'ai_categorization' }, limit: null }],
      },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-free',
      type: PlanType.FREE,
      isActive: true,
    });
    (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.getSubscriptionInfo('user-1');

    expect(prisma.userSubscription.update).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: {
        planId: 'plan-free',
        status: SubscriptionStatus.ACTIVE,
      },
    });
    expect(result.effectivePlanType).toBe(PlanType.FREE);
    expect(result.hadTrial).toBe(true);
    expect(publishPlanUpdated).toHaveBeenCalledWith({ userId: 'user-1', newPlanType: PlanType.FREE });
  });

  // O front precisa saber ate quando vai o acesso depois de cancelar: sem isto a aba Plano nao tinha como dizer.
  it('exposes currentPeriodEnd and cancelAtPeriodEnd from the subscription', async () => {
    const periodEnd = new Date('2026-12-20T00:00:00.000Z');
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      trialEndsAt: null,
      currentPeriodEnd: periodEnd,
      cancelAtPeriodEnd: true,
      plan: { type: PlanType.PRO, name: 'Pro', features: [] },
    });
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.getSubscriptionInfo('user-1');

    expect(result.currentPeriodEnd).toBe('2026-12-20T00:00:00.000Z');
    expect(result.cancelAtPeriodEnd).toBe(true);
  });

  it('reports no period end and no cancellation for a subscription that was never billed', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: false,
      status: SubscriptionStatus.ACTIVE,
      trialEndsAt: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      plan: { type: PlanType.PRO, name: 'Pro', features: [] },
    });
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.getSubscriptionInfo('user-1');

    expect(result.currentPeriodEnd).toBeNull();
    expect(result.cancelAtPeriodEnd).toBe(false);
  });

  // O teste termina "em silencio": o downgrade e aplicado na leitura. Guardar o fim do teste no fallback
  // e o que deixa o front dizer "seu teste terminou em X".
  it('keeps the trial end date when an expired trial falls back to FREE', async () => {
    const endedAt = new Date(Date.now() - 3_600_000);
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'user-1',
      hadTrial: true,
      status: SubscriptionStatus.TRIAL,
      trialEndsAt: endedAt,
      plan: { type: PlanType.PRO, name: 'Pro', features: [] },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free', type: PlanType.FREE, isActive: true });
    (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await service.getSubscriptionInfo('user-1');

    expect(result.effectivePlanType).toBe(PlanType.FREE);
    expect(result.hadTrial).toBe(true);
    expect(result.trialEndsAt).toBe(endedAt.toISOString());
  });

  it('propagates an expired trial to the members of the owner group', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      userId: 'owner-1',
      hadTrial: true,
      status: SubscriptionStatus.TRIAL,
      trialEndsAt: new Date(Date.now() - 1_000),
      plan: { type: PlanType.PRO, name: 'Pro', features: [] },
    });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free', type: PlanType.FREE, isActive: true });
    (prisma.userSubscription.update as jest.Mock).mockResolvedValue({});
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    jest.spyOn(service, 'getImpactedUsersForOwner').mockResolvedValue(['owner-1', 'member-a']);
    const notify = jest.spyOn(service, 'notifyImpactedUsers').mockResolvedValue();

    await service.getSubscriptionInfo('owner-1');

    expect(publishPlanUpdated).toHaveBeenCalledWith({ userId: 'owner-1', newPlanType: PlanType.FREE });
    expect(notify).toHaveBeenCalledWith(['member-a']);
  });

  describe('ensureSubscription (bug 2)', () => {
    it('creates the FREE subscription when the user has none, keeping an existing row untouched', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});

      await service.ensureSubscription('new-user');

      expect(prisma.plan.findUnique).toHaveBeenCalledWith({
        where: { type: PlanType.FREE },
        select: { id: true },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith({
        where: { userId: 'new-user' },
        create: {
          userId: 'new-user',
          planId: 'plan-free',
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: false,
        },
        update: {},
      });
    });

    it('skips the creation when the FREE plan is not seeded', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

      await service.ensureSubscription('new-user');

      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
    });

    it('ignores a concurrent creation of the same subscription (unique constraint)', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockRejectedValue({ code: 'P2002' });

      await expect(service.ensureSubscription('new-user')).resolves.toBeUndefined();
    });

    it('rethrows unexpected errors while creating the subscription', async () => {
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockRejectedValue(new Error('db down'));

      await expect(service.ensureSubscription('new-user')).rejects.toThrow('db down');
    });

    it('creates the FREE subscription on demand before activating the trial of a brand-new user', async () => {
      let created = false;
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.type === PlanType.FREE
          ? { id: 'plan-free' }
          : { id: 'plan-pro', type: PlanType.PRO, name: 'Pro', isActive: true }
      ));
      (prisma.userSubscription.upsert as jest.Mock).mockImplementation(async () => {
        created = true;
        return {};
      });
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (
        created
          ? {
              userId: 'new-user',
              hadTrial: false,
              status: SubscriptionStatus.ACTIVE,
              providerSubscriptionId: null,
              plan: { type: PlanType.FREE },
            }
          : null
      ));

      const result = await service.activateTrial('new-user');

      expect(result.success).toBe(true);
      expect(prisma.userSubscription.updateMany).toHaveBeenCalledWith({
        where: { userId: 'new-user', hadTrial: false },
        data: expect.objectContaining({ planId: 'plan-pro', status: SubscriptionStatus.TRIAL, hadTrial: true }),
      });
    });

    it('creates the FREE subscription on demand before applying a coupon for a brand-new user', async () => {
      let created = false;
      (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free' });
      (prisma.userSubscription.upsert as jest.Mock).mockImplementation(async () => {
        created = true;
        return {};
      });
      (prisma.$transaction as jest.Mock).mockImplementation(async (callback: (tx: typeof prisma) => Promise<unknown>) => callback(prisma as typeof prisma));
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (created
        ? {
            id: 'subscription-new',
            userId: 'new-user',
            planId: 'plan-free',
            plan: { id: 'plan-free', price: { valueOf: () => 0 } },
          }
        : null));
      (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        id: 'coupon-1',
        code: 'WELCOME',
        isRevoked: false,
        maxUses: null,
        currentUses: 0,
        restrictedToUserId: null,
        expiresAt: null,
        promotionId: 'promotion-1',
        promotion: {
          id: 'promotion-1',
          name: 'Boas-vindas',
          status: PromotionStatus.ACTIVE,
          startsAt: new Date(Date.now() - 1_000),
          expiresAt: null,
          applicablePlanId: null,
          maxRedemptions: null,
          currentRedemptions: 0,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: { valueOf: () => 10 },
        },
      });
      (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
      (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
      (prisma.coupon.update as jest.Mock).mockResolvedValue({});
      (prisma.promotion.update as jest.Mock).mockResolvedValue({});

      await expect(service.applyCoupon('new-user', 'welcome')).resolves.toMatchObject({
        success: true,
        couponCode: 'WELCOME',
      });

      expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ userId: 'new-user', subscriptionId: 'subscription-new' }),
      });
    });
  });

  it('ensures the owner family group with the fixed member limit', async () => {
    (prisma.familyGroup.upsert as jest.Mock).mockResolvedValue({ id: 'group-1', ownerId: 'owner-1', maxMembers: 4 });

    await expect(service.ensureFamilyGroup('owner-1')).resolves.toEqual({
      id: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
    });
    expect(prisma.familyGroup.upsert).toHaveBeenCalledWith({
      where: { ownerId: 'owner-1' },
      create: { ownerId: 'owner-1', maxMembers: 4 },
      update: { maxMembers: 4 },
    });
  });

  describe('activateTrial por plano (bug 10)', () => {
    function mockPlans(requested: { id: string; type: PlanType; name?: string; isActive: boolean } | null) {
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.type === PlanType.FREE ? { id: 'plan-free' } : requested
      ));
    }

    beforeEach(() => {
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        userId: 'owner-1',
        hadTrial: false,
        status: SubscriptionStatus.ACTIVE,
        providerSubscriptionId: null,
        plan: { type: PlanType.FREE },
      });
    });

    it('activates a FAMILY trial, ensures the family group and e-mails the plan label', async () => {
      const ensureGroup = jest.spyOn(service, 'ensureFamilyGroup').mockResolvedValue({} as never);
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: true });

      const result = await service.activateTrial('owner-1', PlanType.FAMILY);

      expect(result).toMatchObject({ success: true, planName: 'Família' });
      expect(prisma.plan.findUnique).toHaveBeenCalledWith({ where: { type: PlanType.FAMILY } });
      expect(prisma.userSubscription.updateMany).toHaveBeenCalledWith({
        where: { userId: 'owner-1', hadTrial: false },
        data: expect.objectContaining({ planId: 'plan-family', status: SubscriptionStatus.TRIAL, hadTrial: true }),
      });
      expect(ensureGroup).toHaveBeenCalledWith('owner-1');
      expect(notifyUser).toHaveBeenCalledWith('owner-1', expect.objectContaining({
        templateKey: 'trial-started',
        templateData: expect.objectContaining({ planName: 'Família' }),
        subject: 'Seu trial Família de 7 dias começou',
        idempotencyKey: 'trial-started:owner-1',
      }));
    });

    it('defaults to PRO, keeps the plan name for the API and uses the fixed label in the e-mail', async () => {
      const ensureGroup = jest.spyOn(service, 'ensureFamilyGroup').mockResolvedValue({} as never);
      mockPlans({ id: 'plan-pro', type: PlanType.PRO, name: 'Pro ✦', isActive: true });

      const result = await service.activateTrial('owner-1');

      expect(result).toMatchObject({ success: true, planName: 'Pro ✦' });
      expect(prisma.plan.findUnique).toHaveBeenCalledWith({ where: { type: PlanType.PRO } });
      expect(ensureGroup).not.toHaveBeenCalled();
      expect(notifyUser).toHaveBeenCalledWith('owner-1', expect.objectContaining({
        templateData: expect.objectContaining({ planName: 'Pro' }),
        subject: 'Seu trial Pro de 7 dias começou',
      }));
    });

    it('blocks a FAMILY trial after any previous trial (single hadTrial)', async () => {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        userId: 'owner-1',
        hadTrial: true,
        status: SubscriptionStatus.ACTIVE,
      });
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: true });

      await expect(service.activateTrial('owner-1', PlanType.FAMILY)).resolves.toEqual({
        success: false,
        reason: 'O período de trial já foi utilizado.',
      });
      expect(prisma.userSubscription.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a FAMILY trial when the Família plan is inactive', async () => {
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: false });

      await expect(service.activateTrial('owner-1', PlanType.FAMILY)).resolves.toEqual({
        success: false,
        reason: 'Plano Família não disponível.',
      });
    });

    it('rejects a FAMILY trial for a user who is already an active member of another family group', async () => {
      const ensureGroup = jest.spyOn(service, 'ensureFamilyGroup').mockResolvedValue({} as never);
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: 'owner-1',
        familyGroupId: 'group-other',
        status: FamilyMemberStatus.ACTIVE,
      });
      mockPlans({ id: 'plan-family', type: PlanType.FAMILY, name: 'Família', isActive: true });

      await expect(service.activateTrial('owner-1', PlanType.FAMILY)).resolves.toEqual({
        success: false,
        reason: 'Saia do grupo familiar do qual você participa antes de ativar o trial Família.',
      });
      expect(prisma.userSubscription.updateMany).not.toHaveBeenCalled();
      expect(ensureGroup).not.toHaveBeenCalled();
      expect(prisma.familyGroup.upsert).not.toHaveBeenCalled();
    });
  });

  describe('herança do plano Família com dono em trial', () => {
    function mockOwnerOnFamilyTrial(trialEndsAt: Date) {
      (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async ({ where }) => (
        where.userId === 'member-1'
          ? {
              userId: 'member-1',
              hadTrial: false,
              status: SubscriptionStatus.ACTIVE,
              trialEndsAt: null,
              plan: {
                type: PlanType.FREE,
                name: 'Gratuito',
                features: [{ feature: { key: 'transactions_per_month' }, limit: 50 }],
              },
            }
          : {
              userId: 'owner-1',
              hadTrial: true,
              status: SubscriptionStatus.TRIAL,
              trialEndsAt,
              plan: {
                type: PlanType.FAMILY,
                name: 'Família',
                features: [{ feature: { key: 'ai_categorization' }, limit: null }],
              },
            }
      ));
      (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
        userId: 'member-1',
        status: FamilyMemberStatus.ACTIVE,
        familyGroupId: 'group-1',
        familyGroup: { ownerId: 'owner-1' },
      });
      (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    }

    it('does not pass FAMILY to members once the owner FAMILY trial has expired', async () => {
      mockOwnerOnFamilyTrial(new Date(Date.now() - 1_000));

      const info = await service.getSubscriptionInfo('member-1');

      expect(info).toMatchObject({
        effectivePlanType: PlanType.FREE,
        isFamilyMember: false,
        familyGroupId: null,
        features: [{ featureKey: 'transactions_per_month', limit: 50 }],
      });
    });

    it('keeps passing FAMILY to members while the owner FAMILY trial is running', async () => {
      mockOwnerOnFamilyTrial(new Date(Date.now() + 86_400_000));

      const info = await service.getSubscriptionInfo('member-1');

      expect(info).toMatchObject({
        effectivePlanType: PlanType.FAMILY,
        isFamilyMember: true,
        familyGroupId: 'group-1',
        features: [{ featureKey: 'ai_categorization', limit: null }],
      });
    });
  });

  describe('updateCurrentPlan para FREE com assinatura no gateway (bug 4)', () => {
    const fakeProvider = {
      name: 'stripe' as const,
      createCheckoutSession: jest.fn(),
      verifyAndParseWebhook: jest.fn(),
      cancelSubscription: jest.fn(),
    };

    beforeEach(() => {
      (getPaymentProvider as jest.Mock).mockReturnValue(fakeProvider);
      jest.spyOn(service, 'notifyOwnerAndFamily').mockResolvedValue();
      jest.spyOn(service, 'getSubscriptionInfo').mockResolvedValue({ planType: PlanType.FREE } as never);
      (prisma.plan.findUnique as jest.Mock).mockImplementation(async ({ where }) => ({
        id: where.type === PlanType.FREE ? 'plan-free' : 'plan-pro',
        type: where.type,
        isActive: true,
        name: where.type === PlanType.FREE ? 'Gratuito' : 'Pro',
      }));
      (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({});
    });

    function mockLinkedSubscription(providerSubscriptionId: string | null) {
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        hadTrial: true,
        status: SubscriptionStatus.ACTIVE,
        providerSubscriptionId,
        plan: { type: PlanType.PRO, name: 'Pro' },
      });
    }

    it('cancels the gateway subscription immediately and unlinks it in the same upsert', async () => {
      mockLinkedSubscription('sub_1');
      fakeProvider.cancelSubscription.mockResolvedValue(undefined);

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        userResponse: { planType: PlanType.FREE },
      });

      expect(fakeProvider.cancelSubscription).toHaveBeenCalledWith('sub_1', false);
      expect(prisma.userSubscription.findUnique).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: {
          hadTrial: true,
          status: true,
          providerSubscriptionId: true,
          plan: { select: { type: true, name: true } },
        },
      });
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: {
          planId: 'plan-free',
          status: SubscriptionStatus.ACTIVE,
          trialEndsAt: null,
          hadTrial: true,
          provider: null,
          providerCustomerId: null,
          providerSubscriptionId: null,
          currentPeriodEnd: null,
          cancelAtPeriodEnd: false,
        },
      }));
      expect(fakeProvider.cancelSubscription.mock.invocationCallOrder[0])
        .toBeLessThan((prisma.userSubscription.upsert as jest.Mock).mock.invocationCallOrder[0]);
    });

    it('keeps the paid plan and reports providerCancelFailed when the gateway fails', async () => {
      mockLinkedSubscription('sub_1');
      fakeProvider.cancelSubscription.mockRejectedValue(new Error('Stripe subscription cancellation failed with status 500'));

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        providerCancelFailed: true,
      });

      expect(prisma.userSubscription.upsert).not.toHaveBeenCalled();
      expect(service.notifyOwnerAndFamily).not.toHaveBeenCalled();
      expect(notifyUser).not.toHaveBeenCalled();
    });

    it('treats a provider 404 (already canceled outside the app) as canceled and proceeds with the downgrade', async () => {
      mockLinkedSubscription('sub_1');
      fakeProvider.cancelSubscription.mockRejectedValue(new SubscriptionNotFoundError('sub_1'));

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        userResponse: { planType: PlanType.FREE },
      });

      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: expect.objectContaining({
          providerSubscriptionId: null,
        }),
      }));
    });

    it('downgrades without calling the gateway when the subscription is not linked to one', async () => {
      mockLinkedSubscription(null);

      await expect(service.updateCurrentPlan('user-1', PlanType.FREE)).resolves.toEqual({
        userResponse: { planType: PlanType.FREE },
      });

      expect(getPaymentProvider).not.toHaveBeenCalled();
      expect(prisma.userSubscription.upsert).toHaveBeenCalledWith(expect.objectContaining({
        update: { planId: 'plan-free', status: SubscriptionStatus.ACTIVE, trialEndsAt: null, hadTrial: true },
      }));
    });

    it('does not touch the gateway when the target plan is not FREE', async () => {
      mockLinkedSubscription('sub_1');

      await service.updateCurrentPlan('user-1', PlanType.PRO);

      expect(getPaymentProvider).not.toHaveBeenCalled();
      expect(fakeProvider.cancelSubscription).not.toHaveBeenCalled();
    });
  });
});
