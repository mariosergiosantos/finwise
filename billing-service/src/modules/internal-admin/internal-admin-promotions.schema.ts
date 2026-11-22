import { DiscountType, PromotionStatus } from '@prisma/client';
import { z } from 'zod';

export const VALID_TRANSITIONS: Record<PromotionStatus, PromotionStatus[]> = {
  DRAFT: ['ACTIVE'],
  ACTIVE: ['PAUSED', 'EXPIRED'],
  PAUSED: ['ACTIVE', 'EXPIRED'],
  EXPIRED: [],
};

export const promotionIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const couponIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const couponCodeParamsSchema = z.object({
  code: z.string(),
});

export const couponQuerySchema = z.object({
  promotionId: z.string().uuid().optional(),
});

export const PERCENTAGE_ABOVE_100_MESSAGE = 'O desconto percentual não pode passar de 100%.';
export const EXPIRES_BEFORE_START_MESSAGE = 'A data de expiração precisa ser depois do início.';

/** Regras da promocao (ADM-08): percentual ate 100% e expiracao depois do inicio. Confere o que veio. */
function checkPromotionRules(
  data: { discountType?: string; discountValue?: number; startsAt?: string; expiresAt?: string | null },
  ctx: z.RefinementCtx,
): void {
  if (data.discountType === 'PERCENTAGE' && data.discountValue !== undefined && data.discountValue > 100) {
    ctx.addIssue({ code: 'custom', path: ['discountValue'], message: PERCENTAGE_ABOVE_100_MESSAGE });
  }
  if (data.startsAt && data.expiresAt && new Date(data.expiresAt).getTime() <= new Date(data.startsAt).getTime()) {
    ctx.addIssue({ code: 'custom', path: ['expiresAt'], message: EXPIRES_BEFORE_START_MESSAGE });
  }
}

export const createPromotionBodySchema = z.object({
  name: z.string().min(1),
  description: z.string().optional(),
  discountType: z.nativeEnum(DiscountType),
  discountValue: z.number().positive(),
  applicablePlanId: z.string().uuid().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  startsAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean(),
}).superRefine(checkPromotionRules);

export const updatePromotionBodySchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  discountValue: z.number().positive().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  startsAt: z.string().datetime().optional(),
  // null remove a expiracao (promocao sem fim); omitido mantem o gravado.
  expiresAt: z.string().datetime().nullable().optional(),
  isPublic: z.boolean().optional(),
}).superRefine(checkPromotionRules);

export const updatePromotionStatusBodySchema = z.object({
  status: z.nativeEnum(PromotionStatus),
});

export const promotionResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  description: z.string().nullable(),
  discountType: z.nativeEnum(DiscountType),
  discountValue: z.number(),
  applicablePlanId: z.string().uuid().nullable(),
  maxRedemptions: z.number().nullable(),
  currentRedemptions: z.number(),
  startsAt: z.string(),
  expiresAt: z.string().nullable(),
  status: z.nativeEnum(PromotionStatus),
  isPublic: z.boolean(),
  createdByAdminId: z.string().uuid(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const promotionsListResponseSchema = z.array(promotionResponseSchema);

export const createCouponBodySchema = z.object({
  promotionId: z.string().uuid(),
  code: z.string().min(1).max(50),
  maxUses: z.number().int().positive().optional(),
  restrictedToUserId: z.string().uuid().optional(),
  expiresAt: z.string().datetime().optional(),
});

export const couponResponseSchema = z.object({
  id: z.string().uuid(),
  promotionId: z.string().uuid(),
  code: z.string(),
  maxUses: z.number().nullable(),
  currentUses: z.number(),
  restrictedToUserId: z.string().uuid().nullable(),
  isRevoked: z.boolean(),
  expiresAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const couponsListResponseSchema = z.array(couponResponseSchema);

export const couponUsageResponseSchema = z.object({
  code: z.string(),
  isRevoked: z.boolean(),
  currentUses: z.number(),
  maxUses: z.number().nullable(),
  redemptions: z.array(z.object({
    id: z.string().uuid(),
    userId: z.string().uuid(),
    subscriptionId: z.string().uuid(),
    appliedAt: z.string(),
    discountAmount: z.number(),
  })),
});
