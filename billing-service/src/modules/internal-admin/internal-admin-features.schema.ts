import { z } from 'zod';

export const featureTypeEnum = z.enum(['BOOLEAN', 'LIMIT']);

export const featureIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createFeatureBodySchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/, 'Use apenas minúsculas, números e _'),
  label: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  type: featureTypeEnum.default('BOOLEAN'),
  unit: z.string().max(40).optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const updateFeatureBodySchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/).optional(),
  label: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  type: featureTypeEnum.optional(),
  unit: z.string().max(40).nullable().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const featureResponseSchema = z.object({
  id: z.string().uuid(),
  key: z.string(),
  label: z.string(),
  description: z.string().nullable(),
  type: featureTypeEnum,
  unit: z.string().nullable(),
  sortOrder: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const featuresListResponseSchema = z.array(featureResponseSchema);
