import { z } from 'zod';

export const createSystemCategorySchema = z.object({
  name: z.string().min(1).max(100).describe('Nome da categoria do sistema'),
  parentId: z.string().uuid().nullable().optional().describe('ID da categoria pai (null = categoria raiz)'),
  ruleType: z.enum(['ESSENTIAL', 'LIFESTYLE', 'FINANCIAL_GOALS']).nullable().optional().describe('Tipo para regra 50-30-20'),
  transactionType: z.enum(['income', 'expense']).nullable().optional().describe('Tipo de transacao: receita ou despesa'),
  icon: z.string().max(10).nullable().optional().describe('Emoji ou icone da categoria'),
  color: z.string().max(20).nullable().optional().describe('Cor da categoria (ex: #6366f1)'),
});

export const updateSystemCategorySchema = createSystemCategorySchema.partial();

export const systemCategoryParamSchema = z.object({
  id: z.string().uuid(),
});

export type CreateSystemCategoryInput = z.infer<typeof createSystemCategorySchema>;
export type UpdateSystemCategoryInput = z.infer<typeof updateSystemCategorySchema>;
export type SystemCategoryParam = z.infer<typeof systemCategoryParamSchema>;
