import { z } from 'zod';

const marketingFeatureSchema = z.object({
  text: z.string().min(1),
  included: z.boolean(),
});

export const createPlanSchema = z.object({
  name: z.string().min(1).max(100),
  type: z.enum(['FREE', 'PRO', 'FAMILY']),
  price: z.number().min(0),
  description: z.string().optional(),
  isActive: z.boolean().default(true),
  summary: z.string().optional(),
  period: z.string().optional(),
  ctaLabel: z.string().optional(),
  popular: z.boolean().optional(),
  highlights: z.array(z.string()).optional(),
  marketingFeatures: z.array(marketingFeatureSchema).optional(),
});

export const updatePlanSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  price: z.number().min(0).optional(),
  description: z.string().optional(),
  summary: z.string().optional(),
  period: z.string().optional(),
  ctaLabel: z.string().optional(),
  popular: z.boolean().optional(),
  highlights: z.array(z.string()).optional(),
  marketingFeatures: z.array(marketingFeatureSchema).optional(),
});

export const updatePlanStatusSchema = z.object({
  isActive: z.boolean(),
});

export const planFeaturesSchema = z.object({
  features: z.array(z.object({
    featureId: z.string().uuid(),
    limit: z.number().int().nonnegative().nullable().optional(),
  })),
});

export const planIdParamSchema = z.object({
  id: z.string().uuid(),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;
export type UpdatePlanStatusInput = z.infer<typeof updatePlanStatusSchema>;
export type PlanFeaturesInput = z.infer<typeof planFeaturesSchema>;
