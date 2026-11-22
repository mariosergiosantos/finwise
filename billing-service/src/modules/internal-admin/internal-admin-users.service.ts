import { DiscountType, Prisma, PromotionStatus, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { billingService } from '../billing/billing.service';

const PLAN_WITH_FEATURES = {
  plan: { include: { features: { include: { feature: true } } } },
} as const;

type SubscriptionWithPlan = Prisma.UserSubscriptionGetPayload<{ include: typeof PLAN_WITH_FEATURES }>;

// O admin-hub precisa do nome e do tipo do plano, do fim do período e das features (ADM-03).
function toSubscriptionResponse(subscription: SubscriptionWithPlan) {
  return {
    id: subscription.id,
    userId: subscription.userId,
    planId: subscription.planId,
    planName: subscription.plan.name,
    planType: subscription.plan.type,
    status: subscription.status,
    hadTrial: subscription.hadTrial,
    trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
    currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
    features: subscription.plan.features.map((pf) => ({ featureKey: pf.feature.key, limit: pf.limit })),
    createdAt: subscription.createdAt.toISOString(),
    updatedAt: subscription.updatedAt.toISOString(),
  };
}

export class InternalAdminUsersService {
  async getUserSubscription(userId: string) {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
      include: PLAN_WITH_FEATURES,
    });

    if (!subscription) {
      throw Object.assign(new Error('Assinatura não encontrada.'), { statusCode: 404 });
    }

    return toSubscriptionResponse(subscription);
  }

  async overrideSubscription(userId: string, data: {
    planId: string;
    reason: string;
    expiresAt?: string;
  }) {
    const plan = await prisma.plan.findUnique({ where: { id: data.planId } });

    if (!plan) {
      throw Object.assign(new Error('Plano não encontrado.'), { statusCode: 404 });
    }

    const existing = await prisma.userSubscription.findUnique({ where: { userId } });

    const subscription = await prisma.userSubscription.upsert({
      where: { userId },
      create: {
        userId,
        planId: data.planId,
        status: SubscriptionStatus.ACTIVE,
        hadTrial: false,
        trialEndsAt: data.expiresAt ? new Date(data.expiresAt) : null,
      },
      update: {
        planId: data.planId,
        status: SubscriptionStatus.ACTIVE,
        trialEndsAt: data.expiresAt ? new Date(data.expiresAt) : null,
        hadTrial: existing?.hadTrial ?? false,
      },
      include: PLAN_WITH_FEATURES,
    });

    // Membros do grupo familiar herdam o plano do dono: propaga para o grupo inteiro.
    await billingService.notifyOwnerAndFamily(userId, { source: 'internal-admin' });

    return toSubscriptionResponse(subscription);
  }

  async applyCouponByAdmin(userId: string, couponCode: string) {
    const normalizedCode = couponCode.trim().toUpperCase();

    // Usuário recém-cadastrado ainda não tem a linha no billing (bug 2).
    await billingService.ensureSubscription(userId);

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
        throw Object.assign(new Error('Assinatura não encontrada.'), { statusCode: 404 });
      }

      if (!coupon || coupon.isRevoked) {
        throw Object.assign(new Error('Cupom inválido ou revogado.'), { statusCode: 404 });
      }

      if (coupon.promotion.status !== PromotionStatus.ACTIVE) {
        throw Object.assign(
          new Error('A promoção associada ao cupom não está ativa.'),
          { statusCode: 422 },
        );
      }

      const now = new Date();

      if (coupon.expiresAt && coupon.expiresAt < now) {
        throw Object.assign(new Error('Cupom expirado.'), { statusCode: 422 });
      }

      if (coupon.maxUses !== null && coupon.currentUses >= coupon.maxUses) {
        throw Object.assign(new Error('Cupom sem usos disponíveis.'), { statusCode: 422 });
      }

      const alreadyRedeemed = await tx.couponRedemption.findUnique({
        where: { couponId_userId: { couponId: coupon.id, userId } },
      });

      if (alreadyRedeemed) {
        throw Object.assign(
          new Error('Este cupom já foi utilizado por este usuário.'),
          { statusCode: 422 },
        );
      }

      const planPrice = Number(subscription.plan.price);
      const discountValue = Number(coupon.promotion.discountValue);
      const rawDiscount = coupon.promotion.discountType === DiscountType.PERCENTAGE
        ? planPrice * (discountValue / 100)
        : discountValue;
      const discountAmount = Math.max(0, Math.min(planPrice, Math.round(rawDiscount * 100) / 100));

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
        message: 'Cupom aplicado com sucesso.',
        couponCode: coupon.code,
        promotionName: coupon.promotion.name,
        discountAmount,
      };
    });
  }
}

export const internalAdminUsersService = new InternalAdminUsersService();
