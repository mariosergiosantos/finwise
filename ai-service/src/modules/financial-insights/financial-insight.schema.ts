import { z } from 'zod';

export const generateFinancialInsightsRequestSchema = z.object({
  userId: z.string().uuid(),
  context: z.record(z.string(), z.unknown()),
});

export const financialInsightItemSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  savingsAmount: z.number().min(0).default(0),
  type: z.enum(['saving', 'alert', 'tip']).default('tip'),
});

export const getFinancialInsightsQuerySchema = z.object({
  userId: z.string().uuid(),
});

export type GenerateFinancialInsightsRequest = z.infer<typeof generateFinancialInsightsRequestSchema>;
export type FinancialInsightItem = z.infer<typeof financialInsightItemSchema>;
