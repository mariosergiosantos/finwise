import { z } from 'zod';

export const generateFinancialInsightsRequestSchema = z.object({
  userId: z.string().uuid(),
  context: z.record(z.string(), z.unknown()),
});

export const FINANCIAL_INSIGHT_TYPES = ['saving', 'alert', 'tip'] as const;

// A IA às vezes inventa tipos ("warning", "info"). Tipo desconhecido ou ausente vira
// 'tip' em vez de invalidar o item (bug 11).
function normalizeInsightType(value: unknown): string {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (FINANCIAL_INSIGHT_TYPES as readonly string[]).includes(normalized) ? normalized : 'tip';
}

export const financialInsightItemSchema = z.object({
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  savingsAmount: z.number().min(0).default(0),
  type: z.preprocess(normalizeInsightType, z.enum(FINANCIAL_INSIGHT_TYPES)),
});

export const getFinancialInsightsQuerySchema = z.object({
  userId: z.string().uuid(),
});

export type GenerateFinancialInsightsRequest = z.infer<typeof generateFinancialInsightsRequestSchema>;
export type FinancialInsightItem = z.infer<typeof financialInsightItemSchema>;
