import { z } from 'zod';

export const insightRequestSchema = z.object({
  userId: z.string().uuid(),
  type: z.enum(['spending_pattern', 'budget_alert', 'savings_opportunity', 'invoice_summary']),
  context: z.record(z.string(), z.unknown()),
  // ex: { transactions: [...], budgets: [...], period: "2026-05" }
});

export const insightResponseSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  type: z.string(),
  payload: z.record(z.string(), z.unknown()),
  generatedAt: z.string(),
  expiresAt: z.string().nullable().optional(),
});

export const getInsightsQuerySchema = z.object({
  userId: z.string().uuid(),
  type: z.string().optional(),
  limit: z.coerce.number().int().positive().optional(),
});

export type InsightRequest = z.infer<typeof insightRequestSchema>;
export type InsightResponse = z.infer<typeof insightResponseSchema>;
export type GetInsightsQuery = z.infer<typeof getInsightsQuerySchema>;
