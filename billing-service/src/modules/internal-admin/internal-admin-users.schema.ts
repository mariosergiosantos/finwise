import { z } from 'zod';

export const userIdParamsSchema = z.object({
  userId: z.string().uuid(),
});

export const overrideSubscriptionBodySchema = z.object({
  planId: z.string().uuid(),
  reason: z.string().min(1),
  expiresAt: z.string().datetime().optional(),
});

export const applyCouponByAdminBodySchema = z.object({
  couponCode: z.string().min(1),
});

export const subscriptionResponseSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  planId: z.string().uuid(),
  planName: z.string(),
  planType: z.string(),
  status: z.string(),
  hadTrial: z.boolean(),
  trialEndsAt: z.string().nullable(),
  currentPeriodEnd: z.string().nullable(),
  features: z.array(z.object({ featureKey: z.string(), limit: z.number().nullable() })),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const couponAppliedResponseSchema = z.object({
  message: z.string(),
  couponCode: z.string(),
  promotionName: z.string(),
  discountAmount: z.number(),
});
