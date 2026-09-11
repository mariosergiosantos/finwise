import { DiscountType, PromotionStatus, SubscriptionStatus } from '@prisma/client';
import { publishPlanUpdated } from '../../lib/events';
import { prisma } from '../../lib/prisma';
import { redis } from '../../lib/redis';

function cacheKey(userId: string): string {
  return `subscription:${userId}`;
}

export class InternalAdminUsersService {
  async getUserSubscription(userId: string) {
    const subscription = await prisma.userSubscription.findUnique({
      where: { userId },
    });

    if (!subscription) {
      throw Object.assign(new Error('Assinatura não encontrada.'), { statusCode: 404 });
    }

    return {
      id: subscription.id,
      userId: subscription.userId,
      planId: subscription.planId,
      status: subscription.status,
      hadTrial: subscription.hadTrial,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      createdAt: subscription.createdAt.toISOString(),
      updatedAt: subscription.updatedAt.toISOString(),
    };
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
    });

    await redis.del(cacheKey(userId));

    await publishPlanUpdated({
      userId,
      newPlanType: plan.type,
      source: 'internal-admin',
    });

    return {
      id: subscription.id,
      userId: subscription.userId,
      planId: subscription.planId,
      status: subscription.status,
      hadTrial: subscription.hadTrial,
      trialEndsAt: subscription.trialEndsAt?.toISOString() ?? null,
      createdAt: subscription.createdAt.toISOString(),
      updatedAt: subscription.updatedAt.toISOString(),
    };
  }

  async applyCouponByAdmin(userId: string, couponCode: string) {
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
