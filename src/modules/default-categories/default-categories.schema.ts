import { z } from 'zod';

export const categoryIdParamSchema = z.object({
  id: z.string().uuid(),
});

export const createDefaultCategorySchema = z.object({
  name: z.string().min(1).max(100),
  parentId: z.string().uuid().optional().nullable(),
  ruleType: z.enum(['ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS']).optional().nullable(),
  transactionType: z.enum(['income', 'expense']).optional().nullable(),
  icon: z.string().max(10).optional().nullable(),
  color: z.string().max(20).optional().nullable(),
});

export const updateDefaultCategorySchema = z.object({
  name: z.string().min(1).max(100).optional(),
  parentId: z.string().uuid().optional().nullable(),
  ruleType: z.enum(['ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS']).optional().nullable(),
  transactionType: z.enum(['income', 'expense']).optional().nullable(),
  icon: z.string().max(10).optional().nullable(),
  color: z.string().max(20).optional().nullable(),
}).refine((d) => Object.keys(d).length > 0, { message: 'Pelo menos um campo deve ser fornecido' });

export type CategoryIdParam = z.infer<typeof categoryIdParamSchema>;
export type CreateDefaultCategoryInput = z.infer<typeof createDefaultCategorySchema>;
export type UpdateDefaultCategoryInput = z.infer<typeof updateDefaultCategorySchema>;
