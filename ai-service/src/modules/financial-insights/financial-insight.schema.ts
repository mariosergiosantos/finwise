import { z } from 'zod';

export const generateFinancialInsightsRequestSchema = z.object({
  userId: z.string().uuid(),
  context: z.record(z.string(), z.unknown()),
});

export const FINANCIAL_INSIGHT_TYPES = ['saving', 'alert', 'tip', 'achievement'] as const;

export const DEFAULT_INSIGHT_PRIORITY = 2;

// A IA às vezes inventa tipos ("warning", "info"). Tipo desconhecido ou ausente vira
// 'tip' em vez de invalidar o item (bug 11).
function normalizeInsightType(value: unknown): string {
  const normalized = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return (FINANCIAL_INSIGHT_TYPES as readonly string[]).includes(normalized) ? normalized : 'tip';
}

// Prioridade 1..3: aceita string numérica, arredonda e traz para a faixa; o que não é número vira 2.
function normalizePriority(value: unknown): number {
  const numeric = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof numeric !== 'number' || !Number.isFinite(numeric)) return DEFAULT_INSIGHT_PRIORITY;
  return Math.min(3, Math.max(1, Math.round(numeric)));
}

// signalId ausente, null ou vazio é a "dica geral" (sem sinal de origem).
function normalizeSignalId(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string' && value.trim() === '') return null;
  return typeof value === 'string' ? value.trim() : value;
}

// action vazia não invalida o insight: só fica sem "O que fazer".
function normalizeAction(value: unknown): unknown {
  if (value === null) return undefined;
  if (typeof value === 'string') return value.trim() === '' ? undefined : value.trim();
  return value;
}

/**
 * Item que o modelo devolve. Não há `savingsAmount`: a economia vem do sinal (o service calcula),
 * e o campo, se vier, é descartado pelo Zod. Limites de title/description com folga sobre o prompt (60/220).
 */
export const financialInsightItemSchema = z.object({
  signalId: z.preprocess(normalizeSignalId, z.string().min(1).max(120).nullable()),
  title: z.string().min(1).max(80),
  description: z.string().min(1).max(240),
  action: z.preprocess(normalizeAction, z.string().min(1).max(200).optional()),
  type: z.preprocess(normalizeInsightType, z.enum(FINANCIAL_INSIGHT_TYPES)),
  priority: z.preprocess(normalizePriority, z.number().int().min(1).max(3)),
});

export const getFinancialInsightsQuerySchema = z.object({
  userId: z.string().uuid(),
});

export type GenerateFinancialInsightsRequest = z.infer<typeof generateFinancialInsightsRequestSchema>;
export type FinancialInsightItem = z.infer<typeof financialInsightItemSchema>;
