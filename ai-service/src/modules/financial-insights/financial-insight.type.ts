import type { InsightSignal } from '../../lib/core-finance-service.client';
import type { FINANCIAL_INSIGHT_TYPES } from './financial-insight.schema';

export type FinancialInsightType = (typeof FINANCIAL_INSIGHT_TYPES)[number];

/** Kinds de reforço positivo: o card é sempre uma conquista. */
export const POSITIVE_SIGNAL_KINDS = ['good_savings_rate', 'category_drop', 'goal_near'] as const;

export function signalHasSavings(signal: InsightSignal): boolean {
  return (signal.estimatedMonthlySavings ?? 0) > 0;
}

/**
 * Tipo final do card, decidido no servidor a partir do sinal: o `type` do modelo é só uma
 * sugestão (um modelo local pode marcar budget_over como "achievement").
 * - sem sinal → "tip";
 * - kind de reforço → sempre "achievement";
 * - "alert" e "tip" ficam como vieram;
 * - "saving" só com economia no sinal; "achievement" fora dos kinds de reforço também passa
 *   por aqui: com economia vira "saving", senão "alert" (severity high) ou "tip".
 */
export function resolveInsightType(modelType: FinancialInsightType, signal: InsightSignal | null): FinancialInsightType {
  if (!signal) return 'tip';
  if ((POSITIVE_SIGNAL_KINDS as readonly string[]).includes(signal.kind)) return 'achievement';
  if (modelType === 'alert' || modelType === 'tip') return modelType;
  if (signalHasSavings(signal)) return 'saving';
  return signal.severity === 'high' ? 'alert' : 'tip';
}
