import { z } from 'zod';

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
