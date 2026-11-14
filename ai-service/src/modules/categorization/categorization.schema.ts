import { z } from 'zod';

export const existingCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  parent_id: z.string().nullable().optional(),
  // Tipo que a categoria aceita; null/ausente = serve para ambos (ex.: "Outros").
  transaction_type: z.enum(['income', 'expense']).nullable().optional(),
});

export const extractedTransactionSchema = z.object({
  description: z.string(),
  // Em centavos.
  amount: z.number(),
  date: z.string().nullable().optional(),
  type: z.enum(['income', 'expense']).optional(),
});

// Revisao final (pentest 2026-09-26, achado I3): o caller (core-finance-service
// ai-service.client.ts) nao fragmenta o upload em lotes antes de chamar
// /internal/categorize — um extrato real com mais de 200 lancamentos batia no
// max(200) antigo, o 400 caia no catch do client e TODAS as transacoes do
// upload perdiam a categorizacao (fallback "Outros"), nao so o excedente.
// Mantido: userId como UUID e a forma do payload; removido: o teto de 200 e o
// min(1) em description/categories, que rejeitavam payloads legitimos sem
// mitigar nenhum achado (a validacao de posse/isolamento e por userId, nao
// pelo tamanho do array).
export const categorizeSyncRequestSchema = z.object({
  userId: z.string().uuid(),
  transactions: z.array(extractedTransactionSchema).min(1),
  categories: z.array(existingCategorySchema),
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
  source: z.enum(['exact_match', 'similar_match', 'ai_generated', 'fallback', 'history']).optional(),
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
