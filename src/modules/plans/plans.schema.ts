import { z } from 'zod';

export const createPlanSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['FREE', 'PRO', 'FAMILY']),
  price: z.number().min(0),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
});

export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  price: z.number().min(0).optional(),
  description: z.string().optional(),
});

export const updatePlanStatusSchema = z.object({
  isActive: z.boolean(),
});

export const planFeaturesSchema = z.object({
  features: z.array(z.object({
    featureKey: z.string().min(1),
    limit: z.number().int().positive().nullable().optional(),
  })).min(1, 'Pelo menos uma feature obrigatória'),
});

export const planIdParamSchema = z.object({
  id: z.string().uuid(),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type UpdatePlanStatusInput = z.infer<typeof updatePlanStatusSchema>;
export type PlanFeaturesInput = z.infer<typeof planFeaturesSchema>;
