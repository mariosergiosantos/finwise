import { billingPrisma } from '../../lib/billing-prisma';
import { logAdminAction } from '../../lib/audit';
import {
  CreatePromotionInput,
  UpdatePromotionInput,
  UpdatePromotionStatusInput,
  CreateCouponInput,
  ListPromotionsQuery,
  VALID_TRANSITIONS,
} from './promotions.schema';

export class PromotionsService {
  // ─── Promoções ────────────────────────────────────────────────────────────────

  async listPromotions(query: ListPromotionsQuery) {
    const { status, page, limit } = query;
    const skip = (page - 1) * limit;

    const [promotions, total] = await Promise.all([
      billingPrisma.promotion.findMany({
        where: status ? { status } : undefined,
        include: { _count: { select: { coupons: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      billingPrisma.promotion.count({
        where: status ? { status } : undefined,
      }),
    ]);

    return { promotions, total, page, limit };
  }

  async getPromotion(id: string) {
    const promotion = await billingPrisma.promotion.findUnique({
      where: { id },
      include: { coupons: true, applicablePlan: { select: { id: true, name: true, type: true } } },
    });

    if (!promotion) {
      throw Object.assign(new Error('Promoção não encontrada'), { statusCode: 404 });
    }

    return promotion;
  }

  async createPromotion(data: CreatePromotionInput, adminId: string, ipAddress?: string) {
    const promotion = await billingPrisma.promotion.create({
      data: {
        name: data.name,
        description: data.description,
        discountType: data.discountType,
        discountValue: data.discountValue,
        applicablePlanId: data.applicablePlanId ?? null,
        maxRedemptions: data.maxRedemptions ?? null,
        startsAt: new Date(data.startsAt),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        isPublic: data.isPublic,
        createdByAdminId: adminId,
        status: 'DRAFT',
      },
    });

    await logAdminAction({
      adminId,
      action: 'promotion.created',
      targetType: 'Promotion',
      targetId: promotion.id,
      payload: { name: promotion.name, discountType: promotion.discountType },
      ipAddress,
    });

    return promotion;
  }

  async updatePromotion(id: string, data: UpdatePromotionInput, adminId: string, ipAddress?: string) {
    const promotion = await this.getPromotion(id);

    if (promotion.status === 'EXPIRED') {
      throw Object.assign(
        new Error('Promoções expiradas não podem ser editadas'),
        { statusCode: 422 },
      );
    }

    const updated = await billingPrisma.promotion.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.discountValue !== undefined && { discountValue: data.discountValue }),
        ...(data.maxRedemptions !== undefined && { maxRedemptions: data.maxRedemptions }),
        ...(data.startsAt !== undefined && { startsAt: new Date(data.startsAt) }),
        ...(data.expiresAt !== undefined && { expiresAt: new Date(data.expiresAt) }),
        ...(data.isPublic !== undefined && { isPublic: data.isPublic }),
      },
    });

    await logAdminAction({
      adminId,
      action: 'promotion.updated',
      targetType: 'Promotion',
      targetId: id,
      payload: data as Record<string, unknown>,
      ipAddress,
    });

    return updated;
  }

  async updatePromotionStatus(
    id: string,
    data: UpdatePromotionStatusInput,
    adminId: string,
    ipAddress?: string,
  ) {
    const promotion = await this.getPromotion(id);
    const allowedTransitions = VALID_TRANSITIONS[promotion.status] ?? [];

    if (!allowedTransitions.includes(data.status)) {
      throw Object.assign(
        new Error(`Transição inválida: ${promotion.status} → ${data.status}. Permitidas: ${allowedTransitions.join(', ') || 'nenhuma'}`),
        { statusCode: 422 },
      );
    }

    const updated = await billingPrisma.promotion.update({
      where: { id },
      data: { status: data.status },
    });

    await logAdminAction({
      adminId,
      action: `promotion.status_changed.${data.status.toLowerCase()}`,
      targetType: 'Promotion',
      targetId: id,
      payload: { from: promotion.status, to: data.status },
      ipAddress,
    });

    return updated;
  }

  async softDeletePromotion(id: string, adminId: string, ipAddress?: string) {
    const promotion = await this.getPromotion(id);

    if (promotion.status === 'EXPIRED') {
      throw Object.assign(
        new Error('Promoção já está expirada'),
        { statusCode: 422 },
      );
    }

    const updated = await billingPrisma.promotion.update({
      where: { id },
      data: { status: 'EXPIRED' },
    });

    await logAdminAction({
      adminId,
      action: 'promotion.deleted',
      targetType: 'Promotion',
      targetId: id,
      ipAddress,
    });

    return updated;
  }

  // ─── Cupons ────────────────────────────────────────────────────────────────────

  async listCoupons(promotionId?: string) {
    return billingPrisma.coupon.findMany({
      where: promotionId ? { promotionId } : undefined,
      include: {
        promotion: { select: { id: true, name: true, status: true } },
        _count: { select: { redemptions: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createCoupon(data: CreateCouponInput, adminId: string, ipAddress?: string) {
    const promotion = await billingPrisma.promotion.findUnique({ where: { id: data.promotionId } });

    if (!promotion) {
      throw Object.assign(new Error('Promoção não encontrada'), { statusCode: 404 });
    }

    if (promotion.status === 'EXPIRED') {
      throw Object.assign(
        new Error('Não é possível criar cupons para promoções expiradas'),
        { statusCode: 422 },
      );
    }

    const coupon = await billingPrisma.coupon.create({
      data: {
        promotionId: data.promotionId,
        code: data.code.toUpperCase(),
        maxUses: data.maxUses ?? null,
        restrictedToUserId: data.restrictedToUserId ?? null,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      },
    });

    await logAdminAction({
      adminId,
      action: 'coupon.created',
      targetType: 'Coupon',
      targetId: coupon.id,
      payload: { code: coupon.code, promotionId: data.promotionId },
      ipAddress,
    });

    return coupon;
  }

  async revokeCoupon(id: string, adminId: string, ipAddress?: string) {
    const coupon = await billingPrisma.coupon.findUnique({ where: { id } });

    if (!coupon) {
      throw Object.assign(new Error('Cupom não encontrado'), { statusCode: 404 });
    }

    if (coupon.isRevoked) {
      throw Object.assign(new Error('Cupom já está revogado'), { statusCode: 422 });
    }

    const updated = await billingPrisma.coupon.update({
      where: { id },
      data: { isRevoked: true },
    });

    await logAdminAction({
      adminId,
      action: 'coupon.revoked',
      targetType: 'Coupon',
      targetId: id,
      payload: { code: coupon.code },
      ipAddress,
    });

    return updated;
  }

  async getCouponUsage(code: string) {
    const coupon = await billingPrisma.coupon.findUnique({
      where: { code: code.toUpperCase() },
      include: {
        promotion: { select: { id: true, name: true } },
        redemptions: {
          orderBy: { appliedAt: 'desc' },
          take: 100,
        },
      },
    });

    if (!coupon) {
      throw Object.assign(new Error('Cupom não encontrado'), { statusCode: 404 });
    }

    return coupon;
  }
}

export const promotionsService = new PromotionsService();
