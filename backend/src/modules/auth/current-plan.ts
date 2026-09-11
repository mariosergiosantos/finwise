import {
  Prisma,
  FamilyMemberStatus,
  PlanType,
  SubscriptionStatus,
} from '@prisma/client';
import { prisma } from '../../lib/prisma';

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
  if (!trialEndsAt) return null;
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

function isMissingSubscriptionSchema(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2021' || error.code === 'P2022')
  );
}

async function applyFamilyAccess(
  userId: string,
  baseInfo: CurrentPlanInfo
): Promise<CurrentPlanInfo> {
  const [membership, ownedGroup] = await Promise.all([
    prisma.familyMember.findUnique({
      where: { userId },
      include: {
        familyGroup: {
          select: {
            owner: {
              select: {
                subscription: {
                  include: {
                    plan: {
                      include: {
                        features: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    }),
    prisma.familyGroup.findUnique({
      where: { ownerId: userId },
      select: { id: true },
    }),
  ]);

  const ownerPlan = membership?.familyGroup.owner.subscription?.plan;
  const inheritedFamilyPlan =
    membership?.status === FamilyMemberStatus.ACTIVE &&
    ownerPlan?.type === PlanType.FAMILY;

  if (!inheritedFamilyPlan) {
    return {
      ...baseInfo,
      isFamilyOwner: !!ownedGroup,
    };
  }

  return {
    ...baseInfo,
    effectivePlanType: PlanType.FAMILY,
    features: ownerPlan.features
      .filter((feature) => feature.featureKey !== 'family_members')
      .map((feature) => ({
        featureKey: feature.featureKey,
        limit: feature.limit,
      })),
    isFamilyMember: true,
    familyGroupId: membership.familyGroupId,
    isFamilyOwner: !!ownedGroup,
  };
}

export async function getCurrentPlanInfo(userId: string): Promise<CurrentPlanInfo> {
  try {
    const subscription = await prisma.userSubscription.findUnique({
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

    const isExpiredTrial =
      subscription.status === SubscriptionStatus.TRIAL &&
      !!subscription.trialEndsAt &&
      subscription.trialEndsAt < new Date();

    if (isExpiredTrial) {
      return applyFamilyAccess(
        userId,
        buildFreeFallback({
          hadTrial: subscription.hadTrial,
        })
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
      const ownedGroup = await prisma.familyGroup.findUnique({
        where: { ownerId: userId },
        select: { id: true },
      });

      return {
        ...currentPlan,
        isFamilyOwner: !!ownedGroup,
      };
    }

    return applyFamilyAccess(userId, currentPlan);
  } catch (error) {
    if (isMissingSubscriptionSchema(error)) {
      return buildFreeFallback();
    }

    throw error;
  }
}
