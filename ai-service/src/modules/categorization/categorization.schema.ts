import { z } from 'zod';

export const existingCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  parent_id: z.string().nullable().optional(),
});

export const extractedTransactionSchema = z.object({
  description: z.string().min(1),
  amount: z.number(),
  date: z.string().nullable().optional(),
  type: z.enum(['income', 'expense']).optional(),
});

export const categorizeSyncRequestSchema = z.object({
  userId: z.string().uuid(),
  transactions: z.array(extractedTransactionSchema).min(1).max(200),
  categories: z.array(existingCategorySchema).min(1),
});

export const categorizationResultSchema = z.object({
  description: z.string(),
  amount: z.number(),
  date: z.string().nullable().optional(),
  type: z.enum(['income', 'expense']).optional(),
  categoryId: z.string().optional(),
  categoryName: z.string(),
  subCategoryId: z.string().optional(),
  subCategoryName: z.string().optional(),
  confidence: z.number(),
  source: z.enum(['exact_match', 'similar_match', 'ai_generated', 'history']).optional(),
});

export const categorizeSyncResponseSchema = z.object({
  results: z.array(categorizationResultSchema),
  processedAt: z.string(),
});

export type ExistingCategory = z.infer<typeof existingCategorySchema>;
export type ExtractedTransaction = z.infer<typeof extractedTransactionSchema>;
export type CategorizeSyncRequest = z.infer<typeof categorizeSyncRequestSchema>;
export type CategorizationResult = z.infer<typeof categorizationResultSchema>;

export const extractRequestSchema = z.object({
  userId: z.string().uuid(),
  text: z.string().min(1),
});

export type ExtractRequest = z.infer<typeof extractRequestSchema>;
