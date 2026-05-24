import { z } from 'zod';

export const categoryParamsSchema = z.object({
  id: z.string().uuid(),
});

export const createCategorySchema = z.object({
  name: z.string().min(1).max(100).describe('Nome da categoria'),
  parentId: z.string().uuid().nullable().optional().describe('ID da categoria pai (null = categoria raiz)'),
  ruleType: z.enum(['ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS']).nullable().optional().describe('Tipo para regra 50-30-20'),
  transactionType: z.enum(['income', 'expense']).nullable().optional().describe('Tipo de transação: receita ou despesa'),
  icon: z.string().max(10).nullable().optional().describe('Emoji ou ícone da categoria'),
  color: z.string().max(20).nullable().optional().describe('Cor da categoria (ex: #6366f1)'),
});

export const updateCategorySchema = createCategorySchema.partial();

export const categoryVisibilityParamsSchema = z.object({
  id: z.string().uuid(),
});

export const categoryVisibilityBodySchema = z.object({
  hidden: z.boolean().describe('true = ocultar, false = mostrar'),
});
