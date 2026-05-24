jest.mock('../../lib/billing-prisma', () => ({
  billingPrisma: {
    userSubscription: { findUnique: jest.fn() },
    familyMember: { findUnique: jest.fn() },
    familyGroup: { findUnique: jest.fn() },
  },
}));

jest.mock('../../lib/plan-cache', () => ({
  getPlanFromCache: jest.fn().mockResolvedValue(null),
  setPlanInCache: jest.fn().mockResolvedValue(undefined),
  invalidatePlanCache: jest.fn().mockResolvedValue(undefined),
}));

import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '../../generated/billing-client';
import { billingPrisma } from '../../lib/billing-prisma';
import { getCurrentPlanInfo } from './current-plan';

describe('getCurrentPlanInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns FREE fallback when no subscription exists', async () => {
    (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue(null);
    (billingPrisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (billingPrisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await getCurrentPlanInfo('user-1');

    expect(result.planType).toBe(PlanType.FREE);
    expect(result.features).toEqual([
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ]);
  });

  it('falls back to FREE when a TRIAL subscription is expired', async () => {
    (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      status: SubscriptionStatus.TRIAL,
      trialEndsAt: new Date(Date.now() - 1_000),
      hadTrial: true,
      plan: {
        type: PlanType.PRO,
        name: 'Pro',
        features: [],
      },
    });
    (billingPrisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    (billingPrisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await getCurrentPlanInfo('user-1');

    expect(result.planType).toBe(PlanType.FREE);
    expect(result.hadTrial).toBe(true);
  });

  it('inherits FAMILY features for an active family member on a FREE base plan', async () => {
    (billingPrisma.userSubscription.findUnique as jest.Mock)
      .mockResolvedValueOnce({
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial: false,
        plan: {
          type: PlanType.FREE,
          name: 'Gratuito',
          features: [{ featureKey: 'transactions_per_month', limit: 50 }],
        },
      })
      .mockResolvedValueOnce({
        plan: {
          type: PlanType.FAMILY,
          features: [
            { featureKey: 'advanced_analytics', limit: null },
            { featureKey: 'family_members', limit: 4 },
          ],
        },
      });
    (billingPrisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      status: FamilyMemberStatus.ACTIVE,
      familyGroupId: 'group-1',
      familyGroup: { ownerId: 'owner-1' },
    });
    (billingPrisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);

    const result = await getCurrentPlanInfo('user-1');

    expect(result.effectivePlanType).toBe(PlanType.FAMILY);
    expect(result.isFamilyMember).toBe(true);
    expect(result.features).toEqual([{ featureKey: 'advanced_analytics', limit: null }]);
  });

  it('marks the user as family owner when there is a group owned by the user', async () => {
    (billingPrisma.userSubscription.findUnique as jest.Mock).mockResolvedValue({
      status: SubscriptionStatus.ACTIVE,
      trialEndsAt: null,
      hadTrial: false,
      plan: {
        type: PlanType.PRO,
        name: 'Pro',
        features: [{ featureKey: 'advanced_analytics', limit: null }],
      },
    });
    (billingPrisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ id: 'group-1' });

    const result = await getCurrentPlanInfo('user-1');

    expect(result.isFamilyOwner).toBe(true);
    expect(result.planType).toBe(PlanType.PRO);
  });
});
