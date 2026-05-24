import { billingPrisma } from '../../lib/billing-prisma';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { publishPlanUpdated } from '../../lib/events';
import { OverrideSubscriptionInput, ApplyCouponInput, AuditLogQuery } from './admin-users.schema';

export class AdminUsersService {
  async getUserSubscription(userId: string) {
    const subscription = await billingPrisma.userSubscription.findUnique({
      where: { userId },
      include: {
        plan: { include: { features: true } },
      },
    });

    if (!subscription) {
      throw Object.assign(
        new Error('Assinatura não encontrada para este usuário'),
        { statusCode: 404 },
      );
    }

    return subscription;
  }

  async overrideSubscription(
    userId: string,
    data: OverrideSubscriptionInput,
    adminId: string,
    ipAddress?: string,
  ) {
    // Verifica se o plano existe
    const plan = await billingPrisma.plan.findUnique({ where: { id: data.planId } });
    if (!plan) {
      throw Object.assign(new Error('Plano não encontrado'), { statusCode: 404 });
    }

    const currentSubscription = await billingPrisma.userSubscription.findUnique({
      where: { userId },
      include: { plan: true },
    });

    const previousPlanType = currentSubscription?.plan?.type ?? 'UNKNOWN';

    const updated = await billingPrisma.userSubscription.upsert({
      where: { userId },
      update: {
        planId: data.planId,
        status: 'ACTIVE',
        trialEndsAt: data.expiresAt ? new Date(data.expiresAt) : null,
        updatedAt: new Date(),
      },
      create: {
        userId,
        planId: data.planId,
        status: 'ACTIVE',
        trialEndsAt: data.expiresAt ? new Date(data.expiresAt) : null,
      },
      include: { plan: { include: { features: true } } },
    });

    await logAdminAction({
      adminId,
      action: 'subscription.overridden',
      targetType: 'UserSubscription',
      targetId: updated.id,
      payload: {
        userId,
        previousPlan: previousPlanType,
        newPlan: plan.type,
        reason: data.reason,
        expiresAt: data.expiresAt,
      },
      ipAddress,
    });

    // Publica evento para invalidar cache de feature gates nos outros serviços
    await publishPlanUpdated({
      userId,
      newPlanType: plan.type,
      changedByAdminId: adminId,
      reason: data.reason,
    });

    return updated;
  }

  async applyCouponToUser(
    userId: string,
    data: ApplyCouponInput,
    adminId: string,
    ipAddress?: string,
  ) {
    const coupon = await billingPrisma.coupon.findUnique({
      where: { code: data.couponCode.toUpperCase() },
      include: { promotion: true },
    });

    if (!coupon || coupon.isRevoked) {
      throw Object.assign(new Error('Cupom inválido ou revogado'), { statusCode: 404 });
    }

    if (coupon.promotion.status !== 'ACTIVE') {
      throw Object.assign(
        new Error('A promoção associada a este cupom não está ativa'),
        { statusCode: 422 },
      );
    }

    const now = new Date();
    if (coupon.expiresAt && coupon.expiresAt < now) {
      throw Object.assign(new Error('Cupom expirado'), { statusCode: 422 });
    }

    // Verifica se usuário já usou este cupom
    const alreadyRedeemed = await billingPrisma.couponRedemption.findUnique({
      where: { couponId_userId: { couponId: coupon.id, userId } },
    });

    if (alreadyRedeemed) {
      throw Object.assign(
        new Error('Este cupom já foi utilizado por este usuário'),
        { statusCode: 422 },
      );
    }

    const subscription = await this.getUserSubscription(userId);

    const redemption = await billingPrisma.couponRedemption.create({
      data: {
        couponId: coupon.id,
        userId,
        subscriptionId: subscription.id,
        discountAmount: coupon.promotion.discountValue,
      },
    });

    // Incrementa contador de usos
    await billingPrisma.coupon.update({
      where: { id: coupon.id },
      data: { currentUses: { increment: 1 } },
    });

    await logAdminAction({
      adminId,
      action: 'coupon.applied_by_admin',
      targetType: 'CouponRedemption',
      targetId: redemption.id,
      payload: { userId, couponCode: coupon.code, promotionId: coupon.promotionId },
      ipAddress,
    });

    return { redemption, coupon: { code: coupon.code, promotionName: coupon.promotion.name } };
  }

  async getAuditLog(query: AuditLogQuery) {
    const { adminId, targetType, action, from, to, page, limit } = query;
    const skip = (page - 1) * limit;

    const where = {
      ...(adminId && { adminId }),
      ...(targetType && { targetType }),
      ...(action && { action: { contains: action } }),
      ...(from || to ? {
        createdAt: {
          ...(from && { gte: new Date(from) }),
          ...(to && { lte: new Date(to) }),
        },
      } : {}),
    };

    const [logs, total] = await Promise.all([
      adminPrisma.adminAuditLog.findMany({
        where,
        include: { admin: { select: { id: true, email: true, role: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      adminPrisma.adminAuditLog.count({ where }),
    ]);

    return { logs, total, page, limit };
  }
}

export const adminUsersService = new AdminUsersService();
