import { billingClient } from '../../lib/billing-client';
import { adminPrisma } from '../../lib/admin-prisma';
import { logAdminAction } from '../../lib/audit';
import { resolveUserIdFromEmail } from '../../lib/auth-service.client';
import { OverrideSubscriptionInput, ApplyCouponInput, AuditLogQuery } from './admin-users.schema';

export class AdminUsersService {
  async getUserSubscription(userIdOrEmail: string, admin: { id: string; role: string }) {
    const isEmail = userIdOrEmail.includes('@');
    let userId = userIdOrEmail;

    if (isEmail) {
      const resolved = await resolveUserIdFromEmail(userIdOrEmail);
      if (!resolved) {
        throw Object.assign(new Error('Usuário não encontrado com este e-mail.'), { statusCode: 404 });
      }
      userId = resolved;
    }

    return billingClient.getUserSubscription(userId, admin);
  }

  async overrideSubscription(
    userId: string,
    data: OverrideSubscriptionInput,
    admin: { id: string; role: string },
    ipAddress?: string,
  ) {
    const result = await billingClient.overrideSubscription(userId, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'subscription.overridden',
      targetType: 'UserSubscription',
      targetId: userId,
      payload: {
        userId,
        planId: data.planId,
        reason: data.reason,
        expiresAt: data.expiresAt,
      },
      ipAddress,
    });

    return result;
  }

  async applyCouponToUser(
    userId: string,
    data: ApplyCouponInput,
    admin: { id: string; role: string },
    ipAddress?: string,
  ) {
    const result = await billingClient.applyCouponToUser(userId, data, admin);

    await logAdminAction({
      adminId: admin.id,
      action: 'coupon.applied_by_admin',
      targetType: 'CouponRedemption',
      targetId: userId,
      payload: { userId, couponCode: data.couponCode },
      ipAddress,
    });

    return result;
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
