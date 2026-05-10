import { z } from 'zod';

export const categoryParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createCategorySchema = z.object({
  name: z.string().min(1).max(100).describe('Nome da categoria'),
  parentId: z.string().uuid().nullable().optional().describe('ID da categoria pai (null = categoria raiz)'),
  ruleType: z.enum(['ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS']).nullable().optional().describe('Tipo para regra 50-30-20'),
  transactionType: z.enum(['income', 'expense']).nullable().optional().describe('Tipo de transação: receita ou despesa'),
});

export const updateCategorySchema = createCategorySchema.partial();
