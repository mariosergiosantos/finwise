import { z } from 'zod';

export const institutionParamsSchema = z.object({
  id: z.string().uuid(),
});

export const productParamsSchema = z.object({
  id: z.string().uuid(),
  productId: z.string().uuid(),
});

export const createInstitutionSchema = z.object({
  name: z.string().min(1).max(100).describe('Nome da instituição'),
  sigla: z.string().min(1).max(3).describe('Sigla exibida no avatar (máx 3 chars)'),
  color: z.string().min(1).max(20).describe('Cor do avatar (ex: #6366f1)'),
});

export const updateInstitutionSchema = createInstitutionSchema.partial();

export const createProductSchema = z.object({
  type: z.enum(['bank', 'broker', 'credit_card', 'insurance', 'other']),
  nickname: z.string().max(100).optional(),
});

export const updateProductSchema = createProductSchema.partial();
