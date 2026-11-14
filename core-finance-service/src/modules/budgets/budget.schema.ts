import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const upsertBudgetSchema = z.object({
  categoryId: z.string().uuid().describe('UUID da categoria'),
  monthlyLimit: z.number().positive(),
  month: z.number().int().min(1).max(12).optional().nullable(),
  year: z.number().int().min(2020).optional().nullable(),
  sharedWithFamily: z.boolean().optional(),
});

export const budgetParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listBudgetsQuerySchema = z.object({
  scope: scopeParamSchema,
  month: z.coerce.number().int().min(1).max(12).optional().describe('Mes de referencia (1-12); padrao: o atual'),
  year: z.coerce.number().int().min(2020).optional().describe('Ano de referencia; padrao: o atual'),
});
