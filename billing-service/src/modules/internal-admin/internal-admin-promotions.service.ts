import { DiscountType, PromotionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { EXPIRES_BEFORE_START_MESSAGE, PERCENTAGE_ABOVE_100_MESSAGE, VALID_TRANSITIONS } from './internal-admin-promotions.schema';

/**
 * Percentual ate 100% e expiracao depois do inicio, conferidos no resultado final (no update, o corpo
 * junto com o que esta gravado: o tipo do desconto nao muda depois de criado).
 */
function assertPromotionRules(promotion: {
  discountType: DiscountType;
  discountValue: number;
  startsAt: Date;
  expiresAt: Date | null;
}): void {
  if (promotion.discountType === DiscountType.PERCENTAGE && promotion.discountValue > 100) {
    throw Object.assign(new Error(PERCENTAGE_ABOVE_100_MESSAGE), { statusCode: 400 });
  }
  if (promotion.expiresAt && promotion.expiresAt.getTime() <= promotion.startsAt.getTime()) {
    throw Object.assign(new Error(EXPIRES_BEFORE_START_MESSAGE), { statusCode: 400 });
  }
}

function serializePromotion(promotion: {
  id: string;
  name: string;
  description: string | null;
  discountType: DiscountType;
  discountValue: unknown;
  applicablePlanId: string | null;
  maxRedemptions: number | null;
  currentRedemptions: number;
  startsAt: Date;
  expiresAt: Date | null;
  status: PromotionStatus;
  isPublic: boolean;
  createdByAdminId: string;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: promotion.id,
    name: promotion.name,
    description: promotion.description,
    discountType: promotion.discountType,
    discountValue: Number(promotion.discountValue),
    applicablePlanId: promotion.applicablePlanId,
    maxRedemptions: promotion.maxRedemptions,
    currentRedemptions: promotion.currentRedemptions,
    startsAt: promotion.startsAt.toISOString(),
    expiresAt: promotion.expiresAt?.toISOString() ?? null,
    status: promotion.status,
    isPublic: promotion.isPublic,
    createdByAdminId: promotion.createdByAdminId,
    createdAt: promotion.createdAt.toISOString(),
    updatedAt: promotion.updatedAt.toISOString(),
  };
}

function serializeCoupon(coupon: {
  id: string;
  promotionId: string;
  code: string;
  maxUses: number | null;
  currentUses: number;
  restrictedToUserId: string | null;
  isRevoked: boolean;
  expiresAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: coupon.id,
    promotionId: coupon.promotionId,
    code: coupon.code,
    maxUses: coupon.maxUses,
    currentUses: coupon.currentUses,
    restrictedToUserId: coupon.restrictedToUserId,
    isRevoked: coupon.isRevoked,
    expiresAt: coupon.expiresAt?.toISOString() ?? null,
    createdAt: coupon.createdAt.toISOString(),
    updatedAt: coupon.updatedAt.toISOString(),
  };
}

export class InternalAdminPromotionsService {
  async listPromotions() {
    const promotions = await prisma.promotion.findMany({
      orderBy: { createdAt: 'desc' },
    });

    return promotions.map(serializePromotion);
  }

  async getPromotionById(id: string) {
    const promotion = await prisma.promotion.findUnique({ where: { id } });

    if (!promotion) {
      throw Object.assign(new Error('Promoção não encontrada.'), { statusCode: 404 });
    }

    return serializePromotion(promotion);
  }

  async createPromotion(data: {
    name: string;
    description?: string;
    discountType: DiscountType;
    discountValue: number;
    applicablePlanId?: string;
    maxRedemptions?: number;
    startsAt: string;
    expiresAt?: string;
    isPublic: boolean;
    createdByAdminId: string;
  }) {
    assertPromotionRules({
      discountType: data.discountType,
      discountValue: data.discountValue,
      startsAt: new Date(data.startsAt),
      expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
    });

    const promotion = await prisma.promotion.create({
      data: {
        name: data.name,
        description: data.description ?? null,
        discountType: data.discountType,
        discountValue: data.discountValue,
        applicablePlanId: data.applicablePlanId ?? null,
        maxRedemptions: data.maxRedemptions ?? null,
        startsAt: new Date(data.startsAt),
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
        isPublic: data.isPublic,
        createdByAdminId: data.createdByAdminId,
      },
    });

    return serializePromotion(promotion);
  }

  async updatePromotion(id: string, data: {
    name?: string;
    description?: string;
    discountValue?: number;
    maxRedemptions?: number;
    startsAt?: string;
    expiresAt?: string | null;
    isPublic?: boolean;
  }) {
    const existing = await prisma.promotion.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Promoção não encontrada.'), { statusCode: 404 });
    }

    assertPromotionRules({
      discountType: existing.discountType,
      discountValue: data.discountValue ?? Number(existing.discountValue),
      startsAt: data.startsAt !== undefined ? new Date(data.startsAt) : existing.startsAt,
      expiresAt: data.expiresAt === undefined ? existing.expiresAt : data.expiresAt === null ? null : new Date(data.expiresAt),
    });

    const promotion = await prisma.promotion.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.description !== undefined && { description: data.description }),
        ...(data.discountValue !== undefined && { discountValue: data.discountValue }),
        ...(data.maxRedemptions !== undefined && { maxRedemptions: data.maxRedemptions }),
        ...(data.startsAt !== undefined && { startsAt: new Date(data.startsAt) }),
        ...(data.expiresAt !== undefined && { expiresAt: data.expiresAt === null ? null : new Date(data.expiresAt) }),
        ...(data.isPublic !== undefined && { isPublic: data.isPublic }),
      },
    });

    return serializePromotion(promotion);
  }

  async updatePromotionStatus(id: string, newStatus: PromotionStatus) {
    const existing = await prisma.promotion.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Promoção não encontrada.'), { statusCode: 404 });
    }

    const currentStatus = existing.status as PromotionStatus;
    const allowed = VALID_TRANSITIONS[currentStatus];

    if (!allowed.includes(newStatus)) {
      throw Object.assign(
        new Error(`Transição inválida: ${currentStatus} → ${newStatus}.`),
        { statusCode: 422 },
      );
    }

    const promotion = await prisma.promotion.update({
      where: { id },
      data: { status: newStatus },
    });

    return serializePromotion(promotion);
  }

  async softDeletePromotion(id: string) {
    const existing = await prisma.promotion.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Promoção não encontrada.'), { statusCode: 404 });
    }

    const promotion = await prisma.promotion.update({
      where: { id },
      data: { status: PromotionStatus.EXPIRED },
    });

    return serializePromotion(promotion);
  }

  async listCoupons(promotionId?: string) {
    const coupons = await prisma.coupon.findMany({
      where: promotionId ? { promotionId } : undefined,
      orderBy: { createdAt: 'desc' },
    });

    return coupons.map(serializeCoupon);
  }

  async createCoupon(data: {
    promotionId: string;
    code: string;
    maxUses?: number;
    restrictedToUserId?: string;
    expiresAt?: string;
  }) {
    const promotion = await prisma.promotion.findUnique({ where: { id: data.promotionId } });

    if (!promotion) {
      throw Object.assign(new Error('Promoção não encontrada.'), { statusCode: 404 });
    }

    const normalizedCode = data.code.trim().toUpperCase();

    const existing = await prisma.coupon.findUnique({ where: { code: normalizedCode } });

    if (existing) {
      throw Object.assign(new Error('Código de cupom já existe.'), { statusCode: 409 });
    }

    const coupon = await prisma.coupon.create({
      data: {
        promotionId: data.promotionId,
        code: normalizedCode,
        maxUses: data.maxUses ?? null,
        restrictedToUserId: data.restrictedToUserId ?? null,
        expiresAt: data.expiresAt ? new Date(data.expiresAt) : null,
      },
    });

    return serializeCoupon(coupon);
  }

  async revokeCoupon(id: string) {
    const existing = await prisma.coupon.findUnique({ where: { id } });

    if (!existing) {
      throw Object.assign(new Error('Cupom não encontrado.'), { statusCode: 404 });
    }

    if (existing.isRevoked) {
      throw Object.assign(new Error('Cupom já está revogado.'), { statusCode: 422 });
    }

    const coupon = await prisma.coupon.update({
      where: { id },
      data: { isRevoked: true },
    });

    return serializeCoupon(coupon);
  }

  async getCouponUsage(code: string) {
    const normalizedCode = code.trim().toUpperCase();

    const coupon = await prisma.coupon.findUnique({
      where: { code: normalizedCode },
      include: { redemptions: true },
    });

    if (!coupon) {
      throw Object.assign(new Error('Cupom não encontrado.'), { statusCode: 404 });
    }

    return {
      code: coupon.code,
      isRevoked: coupon.isRevoked,
      currentUses: coupon.currentUses,
      maxUses: coupon.maxUses,
      redemptions: coupon.redemptions.map((r) => ({
        id: r.id,
        userId: r.userId,
        subscriptionId: r.subscriptionId,
        appliedAt: r.appliedAt.toISOString(),
        discountAmount: Number(r.discountAmount),
      })),
    };
  }
}

export const internalAdminPromotionsService = new InternalAdminPromotionsService();
