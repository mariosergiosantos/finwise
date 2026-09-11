import { PlanType } from '@prisma/client';
import { z } from 'zod';

export const planIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const marketingFeatureSchema = z.object({
  text: z.string().min(1),
  included: z.boolean(),
});

export const createPlanBodySchema = z.object({
  name: z.string().min(1),
  type: z.nativeEnum(PlanType),
  price: z.number().nonnegative(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
  summary: z.string().optional(),
  period: z.string().optional(),
  ctaLabel: z.string().optional(),
  popular: z.boolean().optional(),
  highlights: z.array(z.string()).optional(),
  marketingFeatures: z.array(marketingFeatureSchema).optional(),
});

export const updatePlanBodySchema = z.object({
  name: z.string().min(1).optional(),
  price: z.number().nonnegative().optional(),
  description: z.string().optional(),
  summary: z.string().optional(),
  period: z.string().optional(),
  ctaLabel: z.string().optional(),
  popular: z.boolean().optional(),
  highlights: z.array(z.string()).optional(),
  marketingFeatures: z.array(marketingFeatureSchema).optional(),
});

export const updatePlanStatusBodySchema = z.object({
  isActive: z.boolean(),
});

export const planFeaturesBodySchema = z.object({
  features: z.array(z.object({
    featureId: z.string().uuid(),
    limit: z.number().int().nonnegative().nullable().optional(),
  })),
});

export const planFeatureResponseSchema = z.object({
  featureId: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  type: z.enum(['BOOLEAN', 'LIMIT']),
  unit: z.string().nullable(),
  limit: z.number().nullable(),
});

export const planResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.nativeEnum(PlanType),
  price: z.number(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  summary: z.string().nullable(),
  period: z.string(),
  ctaLabel: z.string().nullable(),
  popular: z.boolean(),
  highlights: z.array(z.string()),
  marketingFeatures: z.array(marketingFeatureSchema),
  createdAt: z.string(),
  updatedAt: z.string(),
  features: z.array(planFeatureResponseSchema),
});

export const plansListResponseSchema = z.array(planResponseSchema);
