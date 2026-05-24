import { z } from 'zod';

const VALID_TRANSITIONS: Record<string, string[]> = {
  DRAFT: ['ACTIVE'],
  ACTIVE: ['PAUSED', 'EXPIRED'],
  PAUSED: ['ACTIVE', 'EXPIRED'],
  EXPIRED: [], // estado terminal
};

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
});

export const updatePromotionSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  description: z.string().optional(),
  discountValue: z.number().positive().optional(),
  maxRedemptions: z.number().int().positive().optional(),
  startsAt: z.string().datetime().optional(),
  expiresAt: z.string().datetime().optional(),
  isPublic: z.boolean().optional(),
});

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
