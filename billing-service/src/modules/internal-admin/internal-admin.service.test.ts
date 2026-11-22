jest.mock('../../lib/prisma', () => ({
  prisma: {
    plan: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    planFeature: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
    },
    promotion: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    coupon: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    couponRedemption: {
      findUnique: jest.fn(),
      create: jest.fn(),
    },
    userSubscription: {
      findUnique: jest.fn(),
      upsert: jest.fn(),
      findMany: jest.fn(),
    },
    paymentEvent: {
      count: jest.fn(),
    },
    invoice: {
      findMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/redis', () => ({
  redis: {
    del: jest.fn(),
  },
}));

jest.mock('../../lib/events', () => ({
  publishPlanUpdated: jest.fn(),
}));

jest.mock('../billing/billing.service', () => ({
  billingService: {
    notifyOwnerAndFamily: jest.fn(),
    ensureSubscription: jest.fn(),
  },
}));

import { DiscountType, PlanType, PromotionStatus, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';
import { billingService } from '../billing/billing.service';
import { InternalAdminMetricsService } from './internal-admin-metrics.service';
import { InternalAdminPlansService } from './internal-admin-plans.service';
import { InternalAdminPromotionsService } from './internal-admin-promotions.service';
import { InternalAdminUsersService } from './internal-admin-users.service';

const makePlan = (overrides = {}) => ({
  id: 'plan-1',
  name: 'Pro',
  type: PlanType.PRO,
  price: { valueOf: () => 29.9 },
  description: null,
  isActive: true,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  features: [],
  ...overrides,
});

const makePromotion = (overrides = {}) => ({
  id: 'promo-1',
  name: 'Summer Sale',
  description: null,
  discountType: DiscountType.PERCENTAGE,
  discountValue: { valueOf: () => 20 },
  applicablePlanId: null,
  maxRedemptions: null,
  currentRedemptions: 0,
  startsAt: new Date('2024-01-01'),
  expiresAt: null,
  status: PromotionStatus.DRAFT,
  isPublic: false,
  createdByAdminId: 'admin-1',
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  ...overrides,
});

const makeCoupon = (overrides = {}) => ({
  id: 'coupon-1',
  promotionId: 'promo-1',
  code: 'SAVE20',
  maxUses: null,
  currentUses: 0,
  restrictedToUserId: null,
  isRevoked: false,
  expiresAt: null,
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
  ...overrides,
});

describe('InternalAdminPlansService', () => {
  const service = new InternalAdminPlansService();

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('lists all plans including inactive', async () => {
    (prisma.plan.findMany as jest.Mock).mockResolvedValue([
      makePlan({ isActive: false }),
    ]);

    const result = await service.listPlans();

    expect(result).toHaveLength(1);
    expect(result[0].isActive).toBe(false);
    expect(result[0].price).toBe(29.9);
  });

  it('returns plan by id', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(makePlan());

    const result = await service.getPlanById('plan-1');

    expect(result.id).toBe('plan-1');
    expect(result.price).toBe(29.9);
  });

  it('throws 404 when plan not found by id', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getPlanById('missing')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Plano não encontrado.',
    });
  });

  it('creates a plan with correct data', async () => {
    const created = makePlan({ name: 'New Plan', type: PlanType.FREE, price: { valueOf: () => 0 } });
    (prisma.plan.create as jest.Mock).mockResolvedValue(created);

    const result = await service.createPlan({ name: 'New Plan', type: PlanType.FREE, price: 0 });

    expect(prisma.plan.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ name: 'New Plan', type: PlanType.FREE }),
      include: { features: { include: { feature: true } } },
    });
    expect(result.price).toBe(0);
  });

  it('updates a plan and returns updated data', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(makePlan());
    (prisma.plan.update as jest.Mock).mockResolvedValue(makePlan({ name: 'Updated', price: { valueOf: () => 39.9 } }));

    const result = await service.updatePlan('plan-1', { name: 'Updated', price: 39.9 });

    expect(result.name).toBe('Updated');
    expect(result.price).toBe(39.9);
  });

  it('throws 404 when updating a non-existent plan', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.updatePlan('missing', { name: 'X' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('toggles plan status', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(makePlan());
    (prisma.plan.update as jest.Mock).mockResolvedValue(makePlan({ isActive: false }));

    const result = await service.updatePlanStatus('plan-1', false);

    expect(result.isActive).toBe(false);
    expect(prisma.plan.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isActive: false } }),
    );
  });

  it('throws 404 when toggling status of a non-existent plan', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.updatePlanStatus('missing', true)).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('replaces plan features atomically via transaction', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(makePlan());
    const updatedPlan = makePlan({
      features: [{
        featureId: 'f0000000-0000-4000-8000-000000000003',
        limit: null,
        feature: { key: 'ai_categorization', label: 'Categorização e insights com IA', type: 'BOOLEAN', unit: null },
      }],
    });
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.planFeature.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
    (prisma.planFeature.createMany as jest.Mock).mockResolvedValue({ count: 1 });
    (prisma.plan.findUnique as jest.Mock).mockResolvedValueOnce(makePlan()).mockResolvedValueOnce(updatedPlan);

    const result = await service.replacePlanFeatures('plan-1', [
      { featureId: 'f0000000-0000-4000-8000-000000000003' },
    ]);

    expect(prisma.planFeature.deleteMany).toHaveBeenCalledWith({ where: { planId: 'plan-1' } });
    expect(prisma.planFeature.createMany).toHaveBeenCalledWith({
      data: [{ planId: 'plan-1', featureId: 'f0000000-0000-4000-8000-000000000003', limit: null }],
    });
    expect(result.features).toHaveLength(1);
  });

  it('throws 404 when replacing features of a non-existent plan', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.replacePlanFeatures('missing', [{ featureId: 'f0000000-0000-4000-8000-000000000003' }])).rejects.toMatchObject({
      statusCode: 404,
    });
  });
});

describe('InternalAdminPromotionsService', () => {
  const service = new InternalAdminPromotionsService();

  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('lists all promotions', async () => {
    (prisma.promotion.findMany as jest.Mock).mockResolvedValue([makePromotion()]);

    const result = await service.listPromotions();

    expect(result).toHaveLength(1);
    expect(result[0].discountValue).toBe(20);
  });

  it('returns promotion by id', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion());

    const result = await service.getPromotionById('promo-1');

    expect(result.id).toBe('promo-1');
  });

  it('throws 404 when promotion not found', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getPromotionById('missing')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('creates a promotion', async () => {
    const created = makePromotion({ name: 'Black Friday' });
    (prisma.promotion.create as jest.Mock).mockResolvedValue(created);

    const result = await service.createPromotion({
      name: 'Black Friday',
      discountType: DiscountType.PERCENTAGE,
      discountValue: 20,
      startsAt: '2024-11-29T00:00:00.000Z',
      isPublic: true,
      createdByAdminId: 'admin-1',
    });

    expect(result.name).toBe('Black Friday');
    expect(prisma.promotion.create).toHaveBeenCalled();
  });

  it('updates a promotion', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion());
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ name: 'Updated Promo' }));

    const result = await service.updatePromotion('promo-1', { name: 'Updated Promo' });

    expect(result.name).toBe('Updated Promo');
  });

  // ADM-08: no update a regra vale para o resultado, juntando o corpo com o que esta gravado.
  it('recusa (400) percentual acima de 100 numa promocao percentual gravada', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion());

    await expect(service.updatePromotion('promo-1', { discountValue: 101 })).rejects.toMatchObject({
      statusCode: 400,
      message: 'O desconto percentual não pode passar de 100%.',
    });
    expect(prisma.promotion.update).not.toHaveBeenCalled();
  });

  it('aceita valor acima de 100 numa promocao de valor fixo', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ discountType: DiscountType.FIXED_AMOUNT }));
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ discountType: DiscountType.FIXED_AMOUNT }));

    await service.updatePromotion('promo-1', { discountValue: 150 });

    expect(prisma.promotion.update).toHaveBeenCalled();
  });

  it('recusa (400) expiracao antes do inicio gravado', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ startsAt: new Date('2026-11-27T00:00:00.000Z') }));

    await expect(service.updatePromotion('promo-1', { expiresAt: '2026-11-01T00:00:00.000Z' })).rejects.toMatchObject({
      statusCode: 400,
      message: 'A data de expiração precisa ser depois do início.',
    });
    expect(prisma.promotion.update).not.toHaveBeenCalled();
  });

  it('expiresAt null remove a expiracao gravada (promocao sem fim)', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ expiresAt: new Date('2026-11-30T00:00:00.000Z') }));
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ expiresAt: null }));

    const result = await service.updatePromotion('promo-1', { expiresAt: null });

    expect(prisma.promotion.update).toHaveBeenCalledWith({
      where: { id: 'promo-1' },
      data: expect.objectContaining({ expiresAt: null }),
    });
    expect(result.expiresAt).toBeNull();
  });

  it('recusa (400) inicio depois da expiracao gravada', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ expiresAt: new Date('2026-11-30T00:00:00.000Z') }));

    await expect(service.updatePromotion('promo-1', { startsAt: '2026-12-01T00:00:00.000Z' })).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.promotion.update).not.toHaveBeenCalled();
  });

  it('create recusa (400) as mesmas regras mesmo sem passar pelo schema', async () => {
    const base = { name: 'X', discountType: DiscountType.PERCENTAGE, discountValue: 20, startsAt: '2026-11-27T00:00:00.000Z', isPublic: true, createdByAdminId: 'admin-1' };

    await expect(service.createPromotion({ ...base, discountValue: 120 })).rejects.toMatchObject({ statusCode: 400 });
    await expect(service.createPromotion({ ...base, expiresAt: '2026-11-01T00:00:00.000Z' })).rejects.toMatchObject({ statusCode: 400 });
    expect(prisma.promotion.create).not.toHaveBeenCalled();
  });

  it('throws 404 when updating a non-existent promotion', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.updatePromotion('missing', { name: 'X' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('applies valid state machine transition DRAFT → ACTIVE', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.DRAFT }));
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.ACTIVE }));

    const result = await service.updatePromotionStatus('promo-1', PromotionStatus.ACTIVE);

    expect(result.status).toBe(PromotionStatus.ACTIVE);
    expect(prisma.promotion.update).toHaveBeenCalledWith({
      where: { id: 'promo-1' },
      data: { status: PromotionStatus.ACTIVE },
    });
  });

  it('applies valid state machine transition ACTIVE → PAUSED', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.ACTIVE }));
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.PAUSED }));

    const result = await service.updatePromotionStatus('promo-1', PromotionStatus.PAUSED);

    expect(result.status).toBe(PromotionStatus.PAUSED);
  });

  it('rejects invalid state machine transition DRAFT → PAUSED with 422', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.DRAFT }));

    await expect(service.updatePromotionStatus('promo-1', PromotionStatus.PAUSED)).rejects.toMatchObject({
      statusCode: 422,
    });
  });

  it('rejects invalid state machine transition EXPIRED → ACTIVE with 422', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.EXPIRED }));

    await expect(service.updatePromotionStatus('promo-1', PromotionStatus.ACTIVE)).rejects.toMatchObject({
      statusCode: 422,
    });
  });

  it('soft deletes promotion by setting status to EXPIRED', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.ACTIVE }));
    (prisma.promotion.update as jest.Mock).mockResolvedValue(makePromotion({ status: PromotionStatus.EXPIRED }));

    const result = await service.softDeletePromotion('promo-1');

    expect(result.status).toBe(PromotionStatus.EXPIRED);
    expect(prisma.promotion.update).toHaveBeenCalledWith({
      where: { id: 'promo-1' },
      data: { status: PromotionStatus.EXPIRED },
    });
  });

  it('throws 404 when soft deleting a non-existent promotion', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.softDeletePromotion('missing')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('lists coupons filtered by promotionId', async () => {
    (prisma.coupon.findMany as jest.Mock).mockResolvedValue([makeCoupon()]);

    const result = await service.listCoupons('promo-1');

    expect(prisma.coupon.findMany).toHaveBeenCalledWith({
      where: { promotionId: 'promo-1' },
      orderBy: { createdAt: 'desc' },
    });
    expect(result).toHaveLength(1);
  });

  it('lists all coupons when no promotionId filter', async () => {
    (prisma.coupon.findMany as jest.Mock).mockResolvedValue([makeCoupon()]);

    await service.listCoupons();

    expect(prisma.coupon.findMany).toHaveBeenCalledWith({
      where: undefined,
      orderBy: { createdAt: 'desc' },
    });
  });

  it('creates a coupon with normalized uppercase code', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion());
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.coupon.create as jest.Mock).mockResolvedValue(makeCoupon({ code: 'SAVE20' }));

    const result = await service.createCoupon({
      promotionId: 'promo-1',
      code: 'save20',
    });

    expect(result.code).toBe('SAVE20');
    expect(prisma.coupon.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ code: 'SAVE20' }) }),
    );
  });

  it('throws 409 when coupon code already exists', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(makePromotion());
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(makeCoupon());

    await expect(service.createCoupon({ promotionId: 'promo-1', code: 'SAVE20' })).rejects.toMatchObject({
      statusCode: 409,
    });
  });

  it('throws 404 when creating coupon for non-existent promotion', async () => {
    (prisma.promotion.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.createCoupon({ promotionId: 'missing', code: 'CODE' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('revokes a coupon', async () => {
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(makeCoupon());
    (prisma.coupon.update as jest.Mock).mockResolvedValue(makeCoupon({ isRevoked: true }));

    const result = await service.revokeCoupon('coupon-1');

    expect(result.isRevoked).toBe(true);
    expect(prisma.coupon.update).toHaveBeenCalledWith({
      where: { id: 'coupon-1' },
      data: { isRevoked: true },
    });
  });

  it('throws 422 when revoking an already revoked coupon', async () => {
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(makeCoupon({ isRevoked: true }));

    await expect(service.revokeCoupon('coupon-1')).rejects.toMatchObject({ statusCode: 422 });
  });

  it('throws 404 when revoking a non-existent coupon', async () => {
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.revokeCoupon('missing')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('returns coupon usage with redemptions', async () => {
    const coupon = {
      ...makeCoupon({ code: 'SAVE20', currentUses: 2 }),
      redemptions: [
        {
          id: 'redemption-1',
          userId: 'user-1',
          subscriptionId: 'sub-1',
          appliedAt: new Date('2024-06-01'),
          discountAmount: { valueOf: () => 5.98 },
        },
      ],
    };
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(coupon);

    const result = await service.getCouponUsage('save20');

    expect(result.code).toBe('SAVE20');
    expect(result.currentUses).toBe(2);
    expect(result.redemptions).toHaveLength(1);
    expect(result.redemptions[0].discountAmount).toBe(5.98);
  });

  it('throws 404 when fetching usage of a non-existent coupon code', async () => {
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getCouponUsage('NOTFOUND')).rejects.toMatchObject({ statusCode: 404 });
  });
});

describe('InternalAdminUsersService', () => {
  const service = new InternalAdminUsersService();

  beforeEach(() => {
    jest.resetAllMocks();
    (redis.del as jest.Mock).mockResolvedValue(1);
  });

  it('returns user subscription', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-1',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: false,
      trialEndsAt: null,
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: { id: 'plan-1', name: 'Plano', type: PlanType.PRO, features: [] },
    });

    const result = await service.getUserSubscription('user-1');

    expect(result.userId).toBe('user-1');
    expect(result.status).toBe(SubscriptionStatus.ACTIVE);
  });

  it('returns plan name, type, period end and features so the admin-hub can render the subscription (ADM-03)', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: false,
      trialEndsAt: null,
      currentPeriodEnd: new Date('2025-02-01T00:00:00.000Z'),
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: {
        id: 'plan-pro',
        name: 'Pro',
        type: PlanType.PRO,
        features: [
          { limit: 500, feature: { key: 'transactions' } },
          { limit: null, feature: { key: 'ai_chat' } },
        ],
      },
    });

    const result = await service.getUserSubscription('user-1');

    expect(result).toMatchObject({
      planName: 'Pro',
      planType: PlanType.PRO,
      currentPeriodEnd: '2025-02-01T00:00:00.000Z',
      features: [
        { featureKey: 'transactions', limit: 500 },
        { featureKey: 'ai_chat', limit: null },
      ],
    });
  });

  it('returns the same enriched shape after an override (ADM-03)', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-pro', type: PlanType.PRO, isActive: true });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: false,
      trialEndsAt: null,
      currentPeriodEnd: null,
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: { id: 'plan-pro', name: 'Pro', type: PlanType.PRO, features: [] },
    });

    const result = await service.overrideSubscription('user-1', { planId: 'plan-pro', reason: 'x' });

    expect(result).toMatchObject({ planName: 'Pro', planType: PlanType.PRO, currentPeriodEnd: null, features: [] });
  });

  it('throws 404 when user subscription not found', async () => {
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getUserSubscription('missing')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('overrides subscription, invalidates cache and publishes event', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: true,
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      hadTrial: true,
    });
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: true,
      trialEndsAt: null,
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: { id: 'plan-1', name: 'Plano', type: PlanType.PRO, features: [] },
    });

    const result = await service.overrideSubscription('user-1', {
      planId: 'plan-pro',
      reason: 'Manual override by support',
    });

    expect(result.planId).toBe('plan-pro');
    expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1', { source: 'internal-admin' });
  });

  it('propagates the override to active family members of the user', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({ id: 'plan-free', type: PlanType.FREE, isActive: true });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-free',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: false,
      trialEndsAt: null,
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: { id: 'plan-1', name: 'Plano', type: PlanType.PRO, features: [] },
    });

    await service.overrideSubscription('user-1', { planId: 'plan-free', reason: 'Downgrade' });

    expect(billingService.notifyOwnerAndFamily).toHaveBeenCalledWith('user-1', { source: 'internal-admin' });
  });

  it('overrides subscription with expiration and preserves false trial state when none exists', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue({
      id: 'plan-pro',
      type: PlanType.PRO,
      isActive: true,
    });
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.userSubscription.upsert as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      status: SubscriptionStatus.ACTIVE,
      hadTrial: false,
      trialEndsAt: new Date('2024-12-31T00:00:00.000Z'),
      createdAt: new Date('2024-01-01'),
      updatedAt: new Date('2024-01-01'),
      plan: { id: 'plan-1', name: 'Plano', type: PlanType.PRO, features: [] },
    });

    const result = await service.overrideSubscription('user-1', {
      planId: 'plan-pro',
      reason: 'Temporary access',
      expiresAt: '2024-12-31T00:00:00.000Z',
    });

    expect(prisma.userSubscription.upsert).toHaveBeenCalledWith({
      include: expect.anything(),
      where: { userId: 'user-1' },
      create: expect.objectContaining({
        trialEndsAt: new Date('2024-12-31T00:00:00.000Z'),
      }),
      update: expect.objectContaining({
        trialEndsAt: new Date('2024-12-31T00:00:00.000Z'),
        hadTrial: false,
      }),
    });
    expect(result.trialEndsAt).toBe('2024-12-31T00:00:00.000Z');
  });

  it('throws 404 when overriding with a non-existent plan', async () => {
    (prisma.plan.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.overrideSubscription('user-1', { planId: 'missing', reason: 'test' })).rejects.toMatchObject({
      statusCode: 404,
    });
  });

  it('applies coupon to user subscription by admin', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: '20% OFF',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.PERCENTAGE,
        discountValue: { valueOf: () => 20 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
    (prisma.coupon.update as jest.Mock).mockResolvedValue({});
    (prisma.promotion.update as jest.Mock).mockResolvedValue({});

    const result = await service.applyCouponByAdmin('user-1', 'save20');

    expect(result.couponCode).toBe('SAVE20');
    expect(result.discountAmount).toBe(5.98);
    expect(result.message).toBe('Cupom aplicado com sucesso.');
  });

  it('applies a fixed amount coupon to user subscription by admin', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE10',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: '10 OFF',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
    (prisma.coupon.update as jest.Mock).mockResolvedValue({});
    (prisma.promotion.update as jest.Mock).mockResolvedValue({});

    const result = await service.applyCouponByAdmin('user-1', 'save10');

    expect(result.discountAmount).toBe(10);
  });

  it('creates the FREE subscription on demand before an admin applies a coupon to a brand-new user', async () => {
    let created = false;
    (billingService.ensureSubscription as jest.Mock).mockImplementation(async () => {
      created = true;
    });
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockImplementation(async () => (created
      ? { id: 'sub-new', userId: 'new-user', planId: 'plan-free', plan: { id: 'plan-free', price: { valueOf: () => 0 } } }
      : null));
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE10',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: '10 OFF',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
    (prisma.coupon.update as jest.Mock).mockResolvedValue({});
    (prisma.promotion.update as jest.Mock).mockResolvedValue({});

    const result = await service.applyCouponByAdmin('new-user', 'save10');

    expect(billingService.ensureSubscription).toHaveBeenCalledWith('new-user');
    expect(result.couponCode).toBe('SAVE10');
    expect(prisma.couponRedemption.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'new-user', subscriptionId: 'sub-new' }),
    });
  });

  it('throws 404 when applying coupon for non-existent subscription', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.applyCouponByAdmin('user-1', 'CODE')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Assinatura não encontrada.',
    });
  });

  it('throws 404 when applying a non-existent coupon', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.applyCouponByAdmin('user-1', 'NOTFOUND')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Cupom inválido ou revogado.',
    });
  });

  it('throws 404 when applying a revoked coupon', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'REVOKED',
      isRevoked: true,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: 'Promo',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });

    await expect(service.applyCouponByAdmin('user-1', 'REVOKED')).rejects.toMatchObject({
      statusCode: 404,
      message: 'Cupom inválido ou revogado.',
    });
  });

  it('throws 422 when applying coupon from an inactive promotion', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: 'Promo',
        status: PromotionStatus.DRAFT,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });

    await expect(service.applyCouponByAdmin('user-1', 'SAVE20')).rejects.toMatchObject({
      statusCode: 422,
      message: 'A promoção associada ao cupom não está ativa.',
    });
  });

  it('throws 422 when applying an expired coupon', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'EXPIRED',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: new Date(Date.now() - 1_000),
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: 'Promo',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });

    await expect(service.applyCouponByAdmin('user-1', 'EXPIRED')).rejects.toMatchObject({
      statusCode: 422,
      message: 'Cupom expirado.',
    });
  });

  it('throws 422 when coupon has no uses left', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'MAXED',
      isRevoked: false,
      maxUses: 1,
      currentUses: 1,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: 'Promo',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });

    await expect(service.applyCouponByAdmin('user-1', 'MAXED')).rejects.toMatchObject({
      statusCode: 422,
      message: 'Cupom sem usos disponíveis.',
    });
  });

  it('throws 422 when coupon already redeemed by this user', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'USED',
      isRevoked: false,
      maxUses: null,
      currentUses: 1,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: 'Promo',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.FIXED_AMOUNT,
        discountValue: { valueOf: () => 10 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue({ id: 'redemption-1' });

    await expect(service.applyCouponByAdmin('user-1', 'USED')).rejects.toMatchObject({
      statusCode: 422,
      message: 'Este cupom já foi utilizado por este usuário.',
    });
  });

  it('resgate simultaneo que bate na unicidade (P2002) vira 422 "ja utilizado", nao 500', async () => {
    (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
    (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      id: 'sub-1',
      userId: 'user-1',
      planId: 'plan-pro',
      plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
    });
    (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
      id: 'coupon-1',
      code: 'SAVE20',
      isRevoked: false,
      maxUses: null,
      currentUses: 0,
      expiresAt: null,
      promotionId: 'promo-1',
      promotion: {
        id: 'promo-1',
        name: '20% OFF',
        status: PromotionStatus.ACTIVE,
        discountType: DiscountType.PERCENTAGE,
        discountValue: { valueOf: () => 20 },
      },
    });
    (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.couponRedemption.create as jest.Mock).mockRejectedValue(
      Object.assign(new Error('Unique constraint failed'), { code: 'P2002' }),
    );

    await expect(service.applyCouponByAdmin('user-1', 'SAVE20')).rejects.toMatchObject({
      statusCode: 422,
      message: 'Este cupom já foi utilizado por este usuário.',
    });
    expect(prisma.coupon.update).not.toHaveBeenCalled();
  });

  // ADM-06: o admin aplica as mesmas regras de elegibilidade do resgate do usuario.
  describe('elegibilidade do cupom aplicado pelo admin (ADM-06)', () => {
    function arrange(couponOverrides: Record<string, unknown> = {}, promotionOverrides: Record<string, unknown> = {}) {
      (prisma.$transaction as jest.Mock).mockImplementation(async (cb: (tx: typeof prisma) => Promise<unknown>) => cb(prisma as typeof prisma));
      (prisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
        id: 'sub-1',
        userId: 'user-1',
        planId: 'plan-pro',
        plan: { id: 'plan-pro', price: { valueOf: () => 29.9 } },
      });
      (prisma.coupon.findUnique as jest.Mock).mockResolvedValue({
        id: 'coupon-1',
        code: 'RULES',
        isRevoked: false,
        maxUses: null,
        currentUses: 0,
        expiresAt: null,
        restrictedToUserId: null,
        promotionId: 'promo-1',
        ...couponOverrides,
        promotion: {
          id: 'promo-1',
          name: 'Promo',
          status: PromotionStatus.ACTIVE,
          discountType: DiscountType.FIXED_AMOUNT,
          discountValue: { valueOf: () => 10 },
          startsAt: new Date('2020-01-01'),
          expiresAt: null,
          maxRedemptions: null,
          currentRedemptions: 0,
          applicablePlanId: null,
          ...promotionOverrides,
        },
      });
      (prisma.couponRedemption.findUnique as jest.Mock).mockResolvedValue(null);
    }

    async function expectRejectedWithoutSpending(statusCode: number, message: string) {
      await expect(service.applyCouponByAdmin('user-1', 'RULES')).rejects.toMatchObject({ statusCode, message });
      expect(prisma.couponRedemption.create).not.toHaveBeenCalled();
      expect(prisma.coupon.update).not.toHaveBeenCalled();
      expect(prisma.promotion.update).not.toHaveBeenCalled();
    }

    it('recusa cupom nominal de outro usuario sem gastar o uso dele', async () => {
      arrange({ restrictedToUserId: 'user-A' });
      await expectRejectedWithoutSpending(403, 'Este cupom é nominal.');
    });

    it('aceita cupom nominal quando o destinatario e o proprio usuario', async () => {
      arrange({ restrictedToUserId: 'user-1' });
      (prisma.couponRedemption.create as jest.Mock).mockResolvedValue({});
      (prisma.coupon.update as jest.Mock).mockResolvedValue({});
      (prisma.promotion.update as jest.Mock).mockResolvedValue({});

      await expect(service.applyCouponByAdmin('user-1', 'RULES')).resolves.toMatchObject({ discountAmount: 10 });
    });

    it('recusa quando a promocao ainda nao comecou', async () => {
      arrange({}, { startsAt: new Date(Date.now() + 86_400_000) });
      await expectRejectedWithoutSpending(422, 'A promoção ainda não iniciou.');
    });

    it('recusa quando a promocao ja expirou', async () => {
      arrange({}, { expiresAt: new Date('2021-01-01') });
      await expectRejectedWithoutSpending(422, 'A promoção associada ao cupom expirou.');
    });

    it('recusa quando a promocao atingiu o limite de resgates', async () => {
      arrange({}, { maxRedemptions: 5, currentRedemptions: 5 });
      await expectRejectedWithoutSpending(422, 'A promoção atingiu o limite máximo de resgates.');
    });

    it('recusa quando o cupom nao se aplica ao plano atual do usuario', async () => {
      arrange({}, { applicablePlanId: 'plan-family' });
      await expectRejectedWithoutSpending(422, 'Cupom não aplicável ao plano atual.');
    });
  });
});

describe('InternalAdminMetricsService', () => {
  const service = new InternalAdminMetricsService();

  const makeSubscription = (overrides: Record<string, unknown> = {}) => ({
    id: 'sub-1',
    userId: 'user-1',
    cancelAtPeriodEnd: false,
    plan: { type: PlanType.PRO, price: { valueOf: () => 29.9 } },
    ...overrides,
  });

  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-09-15T12:00:00.000Z'));
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('sums MRR only from active, non-FREE subscriptions and queries with the right filter', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([
        makeSubscription({ plan: { type: PlanType.PRO, price: { valueOf: () => 29.9 } } }),
        makeSubscription({ plan: { type: PlanType.FAMILY, price: { valueOf: () => 49.9 } } }),
      ])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(0);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.mrr).toBe(79.8);
    expect(prisma.userSubscription.findMany).toHaveBeenNthCalledWith(1, {
      where: { status: SubscriptionStatus.ACTIVE, plan: { type: { not: PlanType.FREE } } },
      include: { plan: true },
    });
    expect(prisma.userSubscription.findMany).toHaveBeenNthCalledWith(2, {
      where: { status: SubscriptionStatus.TRIAL, plan: { type: { not: PlanType.FREE } } },
      include: { plan: true },
    });
  });

  it('breaks down active and trial subscribers by plan type', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([
        makeSubscription({ plan: { type: PlanType.PRO, price: { valueOf: () => 29.9 } } }),
        makeSubscription({ plan: { type: PlanType.PRO, price: { valueOf: () => 29.9 } } }),
        makeSubscription({ plan: { type: PlanType.FAMILY, price: { valueOf: () => 49.9 } } }),
        // Não deveria ocorrer na prática (a query já exclui FREE), mas o helper é genérico —
        // cobre o caminho em que um plano não é nem PRO nem FAMILY.
        makeSubscription({ plan: { type: PlanType.FREE, price: { valueOf: () => 0 } } }),
      ])
      .mockResolvedValueOnce([
        makeSubscription({ plan: { type: PlanType.FAMILY, price: { valueOf: () => 49.9 } } }),
      ]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(0);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.activeSubscribers).toEqual({ total: 4, pro: 2, family: 1 });
    expect(result.snapshot.trialSubscribers).toEqual({ total: 1, pro: 0, family: 1 });
  });

  it('counts scheduled cancellations only among active subscriptions, independent of realized churn', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([
        makeSubscription({ cancelAtPeriodEnd: true }),
        makeSubscription({ cancelAtPeriodEnd: true }),
        makeSubscription({ cancelAtPeriodEnd: false }),
      ])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(5);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.churn.scheduledCancellations).toBe(2);
    expect(result.snapshot.churn.canceledCount).toBe(5);
  });

  it('returns null churn rate and LTV when there are no active subscribers', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(0);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.churn.ratePercent).toBeNull();
    expect(result.snapshot.arpu).toBeNull();
    expect(result.snapshot.ltv).toBeNull();
  });

  it('returns null LTV when there are active subscribers but zero churn in the period', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([makeSubscription()])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(0);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.churn.ratePercent).toBe(0);
    expect(result.snapshot.arpu).toBe(29.9);
    expect(result.snapshot.ltv).toBeNull();
  });

  it('computes ARPU, churn rate and LTV when there is realized churn', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([
        makeSubscription(),
        makeSubscription(),
        makeSubscription(),
        makeSubscription(),
      ])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(1);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getMetrics(1);

    expect(result.snapshot.arpu).toBe(29.9);
    expect(result.snapshot.churn.ratePercent).toBe(25);
    expect(result.snapshot.ltv).toBe(119.6);
  });

  it('builds a full monthly revenue series with zeroed buckets for months without paid invoices', async () => {
    (prisma.userSubscription.findMany as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);
    (prisma.paymentEvent.count as jest.Mock).mockResolvedValue(0);
    (prisma.invoice.findMany as jest.Mock).mockResolvedValue([
      { amount: { valueOf: () => 100 }, paidAt: new Date('2026-08-10T00:00:00.000Z') },
      { amount: { valueOf: () => 50 }, paidAt: new Date('2026-08-20T00:00:00.000Z') },
      { amount: { valueOf: () => 10 }, paidAt: null },
      // Fora de qualquer bucket do range solicitado (defensivo — a query já filtra por paidAt no range).
      { amount: { valueOf: () => 999 }, paidAt: new Date('2026-01-05T00:00:00.000Z') },
    ]);

    const result = await service.getMetrics(3);

    expect(result.revenueByMonth).toEqual([
      { month: '2026-07', totalPaid: 0, invoiceCount: 0 },
      { month: '2026-08', totalPaid: 150, invoiceCount: 2 },
      { month: '2026-09', totalPaid: 0, invoiceCount: 0 },
    ]);
  });
});
