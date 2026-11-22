import { z } from 'zod';

const VALID_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['ACTIVE'],
  ACTIVE: ['PAUSED', 'EXPIRED'],
  PAUSED: ['ACTIVE', 'EXPIRED'],
  EXPIRED: [], // estado terminal
};

export const PERCENTAGE_ABOVE_100_MESSAGE = 'O desconto percentual não pode passar de 100%.';
export const EXPIRES_BEFORE_START_MESSAGE = 'A data de expiração precisa ser depois do início.';

/** Regras da promocao (ADM-08): percentual ate 100% e expiracao depois do inicio. O billing-service
// confere de novo, e no update junta com o que esta gravado. */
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

export const createPromotionSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().optional(),
  discountType: z.enum(['PERCENTAGE', 'FIXED_AMOUNT']),
  discountValue: z.number().positive(),
  applicablePlanId: z.string().uuid().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  startsAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean().default(false),
}).superRefine(checkPromotionRules);

export const updatePromotionSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().optional(),
  discountValue: z.number().positive().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  startsAt: z.string().datetime().optional(),
  // null remove a expiracao (promocao sem fim); omitido mantem o gravado.
  expiresAt: z.string().datetime().nullable().optional(),
  isPublic: z.boolean().optional(),
}).superRefine(checkPromotionRules);

export const updatePromotionStatusSchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED']),
}).refine(
  // Validação de transição é feita no service (depende do status atual do BD)
  () => true,
);

export const createCouponSchema = z.object({
  promotionId: z.string().uuid(),
  code: z.string().min(3).max(50).toUpperCase(),
  maxUses: z.number().int().positive().optional(),
  restrictedToUserId: z.string().uuid().optional(),
  expiresAt: z.string().datetime().optional(),
});

export const promotionIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const couponIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const couponCodeParamSchema = z.object({
  code: z.string().min(1),
});

export const listPromotionsQuerySchema = z.object({
  status: z.enum(['DRAFT', 'ACTIVE', 'PAUSED', 'EXPIRED']).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export { VALID_TRANSITIONS };

export type CreatePromotionInput = z.infer<typeof createPromotionSchema>;
export type UpdatePromotionInput = z.infer<typeof updatePromotionSchema>;
export type UpdatePromotionStatusInput = z.infer<typeof updatePromotionStatusSchema>;
export type CreateCouponInput = z.infer<typeof createCouponSchema>;
export type ListPromotionsQuery = z.infer<typeof listPromotionsQuerySchema>;
