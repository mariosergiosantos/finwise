import { z } from 'zod';

export const createFeatureSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/, 'Use apenas minúsculas, números e _'),
  label: z.string().min(1).max(120),
  description: z.string().max(500).optional(),
  type: z.enum(['BOOLEAN', 'LIMIT']).default('BOOLEAN'),
  unit: z.string().max(40).optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const updateFeatureSchema = z.object({
  key: z.string().min(1).max(60).regex(/^[a-z0-9_]+$/).optional(),
  label: z.string().min(1).max(120).optional(),
  description: z.string().max(500).nullable().optional(),
  type: z.enum(['BOOLEAN', 'LIMIT']).optional(),
  unit: z.string().max(40).nullable().optional(),
  sortOrder: z.number().int().nonnegative().optional(),
});

export const featureIdParamSchema = z.object({ id: z.string().uuid() });

export type CreateFeatureInput = z.infer<typeof createFeatureSchema>;
export type UpdateFeatureInput = z.infer<typeof updateFeatureSchema>;
