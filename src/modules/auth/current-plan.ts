import { FamilyMemberStatus, PlanType, SubscriptionStatus } from '../../generated/billing-client';
import { billingPrisma } from '../../lib/billing-prisma';
import { getPlanFromCache, setPlanInCache } from '../../lib/plan-cache';

type PlanFeatureInfo = {
  featureKey: string;
  limit: number | null;
};

export type CurrentPlanInfo = {
  planType: PlanType;
  effectivePlanType: PlanType;
  planName: string;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  hadTrial: boolean;
  trialEndsAt: string | null;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
  familyGroupId: string | null;
  isFamilyOwner: boolean;
};

function getDaysLeftInTrial(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) {
    return null;
  }

  return Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

function buildFreeFallback(overrides?: Partial<CurrentPlanInfo>): CurrentPlanInfo {
  return {
    planType: PlanType.FREE,
    effectivePlanType: PlanType.FREE,
    planName: 'Gratuito',
    status: SubscriptionStatus.ACTIVE,
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
    ...overrides,
  };
}

async function applyFamilyAccess(userId: string, baseInfo: CurrentPlanInfo): Promise<CurrentPlanInfo> {
  const [membership, ownedGroup] = await Promise.all([
    billingPrisma.familyMember.findUnique({
      where: { userId },
      include: { familyGroup: true },
    }),
    billingPrisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    }),
  ]);

  const ownerSubscription = membership
    ? await billingPrisma.userSubscription.findUnique({
        where: { userId: membership.familyGroup.ownerId },
        include: { plan: { include: { features: true } } },
      })
    : null;

  const inheritedFamilyPlan =
    membership?.status === FamilyMemberStatus.ACTIVE &&
    ownerSubscription?.plan.type === PlanType.FAMILY;

  if (!inheritedFamilyPlan || !membership || !ownerSubscription) {
    return {
      ...baseInfo,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  return {
    ...baseInfo,
    effectivePlanType: PlanType.FAMILY,
    features: ownerSubscription.plan.features
      .filter((feature) => feature.featureKey !== 'family_members')
      .map((feature) => ({
        featureKey: feature.featureKey,
        limit: feature.limit,
      })),
    isFamilyMember: true,
    familyGroupId: membership.familyGroupId,
    isFamilyOwner: Boolean(ownedGroup),
  };
}

async function fetchCurrentPlanFromDb(userId: string): Promise<CurrentPlanInfo> {
  const subscription = await billingPrisma.userSubscription.findUnique({
    where: { userId },
    include: {
      plan: {
        include: {
          features: true,
        },
      },
    },
  });

  if (!subscription) {
    return applyFamilyAccess(userId, buildFreeFallback());
  }

  const trialEndsAt = subscription.trialEndsAt;
  const isExpiredTrial =
    subscription.status === SubscriptionStatus.TRIAL &&
    trialEndsAt !== null &&
    trialEndsAt < new Date();

  if (isExpiredTrial) {
    return applyFamilyAccess(
      userId,
      buildFreeFallback({
        hadTrial: subscription.hadTrial,
      }),
    );
  }

  const currentPlan: CurrentPlanInfo = {
    planType: subscription.plan.type,
    effectivePlanType: subscription.plan.type,
    planName: subscription.plan.name,
    status: subscription.status,
    features: subscription.plan.features.map((feature) => ({
      featureKey: feature.featureKey,
      limit: feature.limit,
    })),
    hadTrial: subscription.hadTrial,
    trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
    daysLeftInTrial:
      subscription.status === SubscriptionStatus.TRIAL
        ? getDaysLeftInTrial(subscription.trialEndsAt)
        : null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  };

  if (subscription.plan.type !== PlanType.FREE) {
    const ownedGroup = await billingPrisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    });

    return {
      ...currentPlan,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  return applyFamilyAccess(userId, currentPlan);
}

export async function getCurrentPlanInfo(userId: string): Promise<CurrentPlanInfo> {
  try {
    const cached = await getPlanFromCache(userId);
    if (cached) return cached;
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache read failed, fetching from DB:', err instanceof Error ? err.message : String(err));
  }

  const plan = await fetchCurrentPlanFromDb(userId);

  try {
    await setPlanInCache(userId, plan);
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache write failed, returning plan anyway:', err instanceof Error ? err.message : String(err));
  }

  return plan;
}
