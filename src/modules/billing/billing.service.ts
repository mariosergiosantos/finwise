import {
  DiscountType,
  FamilyMemberStatus,
  PlanType,
  PromotionStatus,
  SubscriptionStatus,
} from '@prisma/client';
import { getInternalUserByEmail, getInternalUserById } from '../../lib/auth-service.client';
import { publishPlanUpdated } from '../../lib/events';
import { notificationServiceClient } from '../../lib/notification-service.client';
import type { FeatureKey } from '../../lib/feature-keys';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';

export interface PlanFeatureInfo {
  featureKey: string;
  limit: number | null;
}

export interface SubscriptionInfo {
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
}

const CACHE_TTL_SECONDS = 300;

const PLAN_RANK: Record<PlanType, number> = {
  [PlanType.FREE]: 0,
  [PlanType.PRO]: 1,
  [PlanType.FAMILY]: 1,
};

function cacheKey(userId: string): string {
  return `subscription:${userId}`;
}

function getDaysLeftInTrial(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) {
    return null;
  }

  return Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

function buildFreeFallback(overrides?: Partial<SubscriptionInfo>): SubscriptionInfo {
  return {
    planType: PlanType.FREE,
    effectivePlanType: PlanType.FREE,
    planName: 'Gratuito',
    status: SubscriptionStatus.ACTIVE,
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
      { featureKey: 'accounts_active', limit: 2 },
      { featureKey: 'goals_active', limit: 2 },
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

function calculateDiscountAmount(params: {
  planPrice: number;
  discountType: DiscountType;
  discountValue: number;
}): number {
  const rawDiscount = params.discountType === DiscountType.PERCENTAGE
    ? params.planPrice * (params.discountValue / 100)
    : params.discountValue;

  return Math.max(0, Math.min(params.planPrice, Math.round(rawDiscount * 100) / 100));
}

export class BillingService {
  async listPlans(): Promise<Array<{
    id: string;
    name: string;
    type: PlanType;
    price: number;
    description: string | null;
    summary: string | null;
    period: string;
    ctaLabel: string | null;
    popular: boolean;
    highlights: string[];
    marketingFeatures: Array<{ text: string; included: boolean }>;
    features: PlanFeatureInfo[];
  }>> {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      include: { features: { include: { feature: true } } },
      orderBy: { price: 'asc' },
    });

    return plans.map((plan) => ({
      id: plan.id,
      name: plan.name,
      type: plan.type,
      price: Number(plan.price),
      description: plan.description,
      summary: plan.summary,
      period: plan.period,
      ctaLabel: plan.ctaLabel,
      popular: plan.popular,
      highlights: plan.highlights ?? [],
      marketingFeatures: (Array.isArray(plan.marketingFeatures) ? plan.marketingFeatures : []) as Array<{ text: string; included: boolean }>,
      features: plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
    }));
  }

  async invalidateCache(userId: string): Promise<void> {
    await redis.del(cacheKey(userId));
  }

  async getSubscriptionInfo(userId: string): Promise<SubscriptionInfo> {
    const cached = await redis.get(cacheKey(userId));

    if (cached) {
      const info = JSON.parse(cached) as SubscriptionInfo;
      const expiredTrial = info.status === SubscriptionStatus.TRIAL
        && info.trialEndsAt
        && new Date(info.trialEndsAt) < new Date();

      if (!expiredTrial) {
        return info;
      }

      await this.invalidateCache(userId);
    }

    return this.fetchFromDb(userId);
  }

  async hasFeatureAccess(userId: string, featureKey: FeatureKey): Promise<boolean> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.some((feature) => feature.featureKey === featureKey);
  }

  async getFeatureLimit(userId: string, featureKey: FeatureKey): Promise<number | null | undefined> {
    const info = await this.getSubscriptionInfo(userId);
    const feature = info.features.find((entry) => entry.featureKey === featureKey);
    return feature?.limit;
  }

  async activateTrial(
    userId: string,
  ): Promise<{ success: true; trialEndsAt: Date } | { success: false; reason: string }> {
    const subscription = await prisma.userSubscription.findUnique({ where: { userId } });

    if (!subscription) {
      return { success: false, reason: 'Assinatura não encontrada.' };
    }

    if (subscription.hadTrial) {
      return { success: false, reason: 'O período de trial já foi utilizado.' };
    }

    const proPlan = await prisma.plan.findUnique({ where: { type: PlanType.PRO } });

    if (!proPlan?.isActive) {
      return { success: false, reason: 'Plano Pro não disponível.' };
    }

    const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.userSubscription.update({
      where: { userId },
      data: {
        planId: proPlan.id,
        status: SubscriptionStatus.TRIAL,
        trialEndsAt,
        hadTrial: true,
      },
    });

    await this.notifyImpactedUsers(await this.getImpactedUsersForOwner(userId));

    const user = await getInternalUserById(userId);
    if (user?.email) {
      await notificationServiceClient.sendTransactionalEmail({
        recipient: user.email,
        templateKey: 'trial-started',
        templateData: { trialEndsAt: trialEndsAt.toISOString() },
        subject: 'Seu trial Pro de 7 dias começou',
        fallbackBody: `Seu trial do plano Pro comeca agora e termina em ${trialEndsAt.toISOString()}.`,
        idempotencyKey: `trial-started:${userId}`,
      });
    }

    return { success: true, trialEndsAt };
  }

  async updateCurrentPlan(
    userId: string,
    planType: PlanType,
  ): Promise<{ userResponse: SubscriptionInfo } | { planNotFound: true }> {
    const [plan, existingSubscription] = await Promise.all([
      prisma.plan.findUnique({
        where: { type: planType },
        select: { id: true, type: true, isActive: true, name: true },
      }),
      prisma.userSubscription.findUnique({
        where: { userId },
        select: { hadTrial: true, status: true, plan: { select: { type: true, name: true } } },
      }),
    ]);

    if (!plan || !plan.isActive) {
      return { planNotFound: true };
    }

    const hadTrial = Boolean(
      existingSubscription?.hadTrial || existingSubscription?.status === SubscriptionStatus.TRIAL,
    );

    await prisma.userSubscription.upsert({
      where: { userId },
      create: {
        userId,
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
      update: {
        planId: plan.id,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: null,
        hadTrial,
      },
    });

    if (plan.type === PlanType.FAMILY) {
      await prisma.familyGroup.upsert({
        where: { ownerId: userId },
        create: { ownerId: userId, maxMembers: 4 },
        update: { maxMembers: 4 },
      });
    }

    const impactedUsers = await this.getImpactedUsersForOwner(userId);
    await this.notifyImpactedUsers(impactedUsers);

    if (existingSubscription?.plan && existingSubscription.plan.type !== plan.type) {
      const user = await getInternalUserById(userId);
      if (user?.email) {
        await notificationServiceClient.sendTransactionalEmail({
          recipient: user.email,
          templateKey: 'plan-changed',
          templateData: {
            previousPlanName: existingSubscription.plan.name,
            newPlanName: plan.name,
            effectiveDate: new Date().toISOString(),
            direction: PLAN_RANK[plan.type] >= PLAN_RANK[existingSubscription.plan.type] ? 'upgrade' : 'downgrade',
          },
          subject: `Seu plano FinWise foi atualizado para ${plan.name}`,
          fallbackBody: `Seu plano mudou de ${existingSubscription.plan.name} para ${plan.name}.`,
          idempotencyKey: `plan-changed:${userId}:${plan.type}:${new Date().toISOString().slice(0, 16)}`,
        });
      }
    }

    return { userResponse: await this.getSubscriptionInfo(userId) };
  }

  async inviteFamilyMember(
    ownerId: string,
    inviteeEmail: string,
  ): Promise<{ success: true; memberId: string } | { success: false; reason: string }> {
    const ownerInfo = await this.getSubscriptionInfo(ownerId);

    if (ownerInfo.planType !== PlanType.FAMILY) {
      return { success: false, reason: 'É necessário o plano Família para convidar membros.' };
    }

    const invitee = await getInternalUserByEmail(inviteeEmail.trim());

    if (!invitee || invitee.deletedAt) {
      return { success: false, reason: 'Usuário não encontrado.' };
    }

    if (invitee.id === ownerId) {
      return { success: false, reason: 'Você não pode se convidar.' };
    }

    let familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });

    if (!familyGroup) {
      familyGroup = await prisma.familyGroup.create({
        data: { ownerId, maxMembers: 4 },
      });
    }

    const activeOrPending = await prisma.familyMember.count({
      where: {
        familyGroupId: familyGroup.id,
        status: { in: [FamilyMemberStatus.PENDING, FamilyMemberStatus.ACTIVE] },
      },
    });

    if (activeOrPending >= familyGroup.maxMembers - 1) {
      return {
        success: false,
        reason: `Limite de ${familyGroup.maxMembers} membros atingido.`,
      };
    }

    const existing = await prisma.familyMember.findUnique({ where: { userId: invitee.id } });

    if (existing && existing.familyGroupId === familyGroup.id && existing.status !== FamilyMemberStatus.REMOVED) {
      return { success: false, reason: 'Usuário já está no seu grupo familiar.' };
    }

    if (existing && existing.familyGroupId !== familyGroup.id && existing.status !== FamilyMemberStatus.REMOVED) {
      return { success: false, reason: 'Usuário já pertence a outro grupo familiar.' };
    }

    const member = existing
      ? await prisma.familyMember.update({
          where: { id: existing.id },
          data: {
            familyGroupId: familyGroup.id,
            status: FamilyMemberStatus.PENDING,
            invitedAt: new Date(),
            joinedAt: null,
          },
        })
      : await prisma.familyMember.create({
          data: {
            familyGroupId: familyGroup.id,
            userId: invitee.id,
            status: FamilyMemberStatus.PENDING,
          },
        });

    return { success: true, memberId: member.id };
  }

  async acceptFamilyInvite(
    userId: string,
    memberId: string,
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, userId, status: FamilyMemberStatus.PENDING },
    });

    if (!member) {
      return { success: false, reason: 'Convite não encontrado ou já processado.' };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: {
        status: FamilyMemberStatus.ACTIVE,
        joinedAt: new Date(),
      },
    });

    await this.notifyImpactedUsers([userId]);
    return { success: true };
  }

  async removeFamilyMember(
    ownerId: string,
    memberId: string,
  ): Promise<{ success: true } | { success: false; reason: string }> {
    const familyGroup = await prisma.familyGroup.findUnique({ where: { ownerId } });

    if (!familyGroup) {
      return { success: false, reason: 'Grupo familiar não encontrado.' };
    }

    const member = await prisma.familyMember.findFirst({
      where: { id: memberId, familyGroupId: familyGroup.id },
    });

    if (!member) {
      return { success: false, reason: 'Membro não encontrado no seu grupo.' };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: { status: FamilyMemberStatus.REMOVED },
    });

    await this.notifyImpactedUsers([member.userId]);
    return { success: true };
  }

  async applyCoupon(
    userId: string,
    couponCode: string,
  ): Promise<
    | { success: true; couponCode: string; promotionName: string; discountAmount: number }
    | { success: false; reason: string; statusCode: number }
  > {
    const normalizedCode = couponCode.trim().toUpperCase();

    return prisma.$transaction(async (tx) => {
      const [subscription, coupon] = await Promise.all([
        tx.userSubscription.findUnique({
          where: { userId },
          include: { plan: true },
        }),
        tx.coupon.findUnique({
          where: { code: normalizedCode },
          include: { promotion: true },
        }),
      ]);

      if (!subscription) {
        return { success: false, reason: 'Assinatura não encontrada.', statusCode: 404 } as const;
      }

      if (!coupon || coupon.isRevoked) {
        return { success: false, reason: 'Cupom inválido ou revogado.', statusCode: 404 } as const;
      }

      const now = new Date();

      if (coupon.promotion.status !== PromotionStatus.ACTIVE) {
        return {
          success: false,
          reason: 'A promoção associada ao cupom não está ativa.',
          statusCode: 422,
        } as const;
      }

      if (coupon.promotion.startsAt > now) {
        return {
          success: false,
          reason: 'A promoção ainda não iniciou.',
          statusCode: 422,
        } as const;
      }

      if (coupon.promotion.expiresAt && coupon.promotion.expiresAt < now) {
        return {
          success: false,
          reason: 'A promoção associada ao cupom expirou.',
          statusCode: 422,
        } as const;
      }

      if (coupon.expiresAt && coupon.expiresAt < now) {
        return { success: false, reason: 'Cupom expirado.', statusCode: 422 } as const;
      }

      if (coupon.restrictedToUserId && coupon.restrictedToUserId !== userId) {
        return { success: false, reason: 'Este cupom é nominal.', statusCode: 403 } as const;
      }

      if (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses) {
        return { success: false, reason: 'Cupom sem usos disponíveis.', statusCode: 422 } as const;
      }

      if (
        coupon.promotion.maxRedemptions !== null
        && coupon.promotion.currentRedemptions >= coupon.promotion.maxRedemptions
      ) {
        return {
          success: false,
          reason: 'A promoção atingiu o limite máximo de resgates.',
          statusCode: 422,
        } as const;
      }

      if (
        coupon.promotion.applicablePlanId
        && coupon.promotion.applicablePlanId !== subscription.planId
      ) {
        return {
          success: false,
          reason: 'Cupom não aplicável ao plano atual.',
          statusCode: 422,
        } as const;
      }

      const alreadyRedeemed = await tx.couponRedemption.findUnique({
        where: { couponId_userId: { couponId: coupon.id, userId } },
      });

      if (alreadyRedeemed) {
        return {
          success: false,
          reason: 'Este cupom já foi utilizado por este usuário.',
          statusCode: 422,
        } as const;
      }

      const discountAmount = calculateDiscountAmount({
        planPrice: Number(subscription.plan.price),
        discountType: coupon.promotion.discountType,
        discountValue: Number(coupon.promotion.discountValue),
      });

      await tx.couponRedemption.create({
        data: {
          couponId: coupon.id,
          userId,
          subscriptionId: subscription.id,
          discountAmount,
        },
      });

      await Promise.all([
        tx.coupon.update({
          where: { id: coupon.id },
          data: { currentUses: { increment: 1 } },
        }),
        tx.promotion.update({
          where: { id: coupon.promotionId },
          data: { currentRedemptions: { increment: 1 } },
        }),
      ]);

      return {
        success: true,
        couponCode: coupon.code,
        promotionName: coupon.promotion.name,
        discountAmount,
      } as const;
    });
  }

  private async fetchFromDb(userId: string): Promise<SubscriptionInfo> {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      include: {
        plan: {
          include: {
            features: { include: { feature: true } },
          },
        },
      },
    });

    if (!subscription) {
      return this.cacheAndReturn(userId, await this.applyFamilyAccess(userId, buildFreeFallback()));
    }

    const expiredTrial = subscription.status === SubscriptionStatus.TRIAL
      && subscription.trialEndsAt
      && subscription.trialEndsAt < new Date();

    if (expiredTrial) {
      const freePlan = await prisma.plan.findUnique({ where: { type: PlanType.FREE } });

      if (freePlan) {
        await prisma.userSubscription.update({
          where: { userId },
          data: {
            planId: freePlan.id,
            status: SubscriptionStatus.ACTIVE,
          },
        });
      }

      return this.cacheAndReturn(
        userId,
        await this.applyFamilyAccess(
          userId,
          buildFreeFallback({
            hadTrial: subscription.hadTrial,
          }),
        ),
      );
    }

    const baseInfo: SubscriptionInfo = {
      planType: subscription.plan.type,
      effectivePlanType: subscription.plan.type,
      planName: subscription.plan.name,
      status: subscription.status,
      features: subscription.plan.features.map((pf) => ({
        featureKey: pf.feature.key,
        limit: pf.limit,
      })),
      hadTrial: subscription.hadTrial,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      daysLeftInTrial: subscription.status === SubscriptionStatus.TRIAL
        ? getDaysLeftInTrial(subscription.trialEndsAt)
        : null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    };

    const info = subscription.plan.type === PlanType.FREE
      ? await this.applyFamilyAccess(userId, baseInfo)
      : {
          ...baseInfo,
          isFamilyOwner: Boolean(await prisma.familyGroup.findUnique({
            where: { ownerId: userId },
            select: { id: true },
          })),
        };

    return this.cacheAndReturn(userId, info);
  }

  private async applyFamilyAccess(userId: string, baseInfo: SubscriptionInfo): Promise<SubscriptionInfo> {
    const [membership, ownedGroup] = await Promise.all([
      prisma.familyMember.findUnique({
        where: { userId },
        include: { familyGroup: true },
      }),
      prisma.familyGroup.findUnique({
        where: { ownerId: userId },
        select: { id: true },
      }),
    ]);

    const ownerSubscription = membership
      ? await prisma.userSubscription.findUnique({
          where: { userId: membership.familyGroup.ownerId },
          include: { plan: { include: { features: { include: { feature: true } } } } },
        })
      : null;

    const inheritedFamilyPlan = membership?.status === FamilyMemberStatus.ACTIVE
      && ownerSubscription?.plan.type === PlanType.FAMILY;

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
        .filter((pf) => pf.feature.key !== 'family_members')
        .map((pf) => ({
          featureKey: pf.feature.key,
          limit: pf.limit,
        })),
      isFamilyMember: true,
      familyGroupId: membership.familyGroupId,
      isFamilyOwner: Boolean(ownedGroup),
    };
  }

  private async cacheAndReturn(userId: string, info: SubscriptionInfo): Promise<SubscriptionInfo> {
    await redis.set(cacheKey(userId), JSON.stringify(info), 'EX', CACHE_TTL_SECONDS);
    return info;
  }

  private async getImpactedUsersForOwner(ownerId: string): Promise<string[]> {
    const group = await prisma.familyGroup.findUnique({
      where: { ownerId },
      include: {
        members: {
          where: { status: FamilyMemberStatus.ACTIVE },
          select: { userId: true },
        },
      },
    });

    if (!group) {
      return [ownerId];
    }

    return [ownerId, ...group.members.map((member) => member.userId)];
  }

  private async notifyImpactedUsers(userIds: string[]): Promise<void> {
    for (const userId of [...new Set(userIds)]) {
      await this.invalidateCache(userId);
      const info = await this.getSubscriptionInfo(userId);
      await publishPlanUpdated({
        userId,
        newPlanType: info.effectivePlanType,
      });
    }
  }
}

export const billingService = new BillingService();
