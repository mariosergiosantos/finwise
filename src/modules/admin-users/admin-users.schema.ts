import { z } from 'zod';

export const overrideSubscriptionSchema = z.object({
  planId: z.string().uuid('planId deve ser um UUID válido'),
  reason: z.string().min(1, 'Motivo obrigatório').max(500),
  expiresAt: z.string().datetime().optional(),
});

export const applyCouponSchema = z.object({
  couponCode: z.string().min(1),
});

export const userIdParamSchema = z.object({
  userId: z.string().uuid(),
});

// Aceita UUID ou e-mail — o service resolve e-mail → UUID antes de chamar o billing
export const userLookupParamSchema = z.object({
  userId: z.string().min(1),
});

export const auditLogQuerySchema = z.object({
  adminId: z.string().uuid().optional(),
  targetType: z.string().optional(),
  action: z.string().optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
});

export type OverrideSubscriptionInput = z.infer<typeof overrideSubscriptionSchema>;
export type ApplyCouponInput = z.infer<typeof applyCouponSchema>;
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;
