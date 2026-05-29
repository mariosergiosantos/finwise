import { PlanType } from '@prisma/client';
import { z } from 'zod';

export const planIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createPlanBodySchema = z.object({
  name: z.string().min(1),
  type: z.nativeEnum(PlanType),
  price: z.number().nonnegative(),
  description: z.string().optional(),
  isActive: z.boolean().optional(),
});

export const updatePlanBodySchema = z.object({
  name: z.string().min(1).optional(),
  price: z.number().nonnegative().optional(),
  description: z.string().optional(),
});

export const updatePlanStatusBodySchema = z.object({
  isActive: z.boolean(),
});

export const planFeaturesBodySchema = z.object({
  features: z.array(z.object({
    featureKey: z.string().min(1),
    limit: z.number().int().nonnegative().optional(),
  })).min(1),
});

export const planFeatureResponseSchema = z.object({
  id: z.string().uuid(),
  featureKey: z.string(),
  limit: z.number().nullable(),
});

export const planResponseSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  type: z.nativeEnum(PlanType),
  price: z.number(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  features: z.array(planFeatureResponseSchema),
});

export const plansListResponseSchema = z.array(planResponseSchema);
