import { z } from 'zod';
import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

/**
 * Contexto dos insights (`GET /internal/sync/analytics-context`, contrato 1 de
 * docs/superpowers/plans/2026-11-18-insights-mais-valor.md). O parse é tolerante de propósito:
 * - `period` e `summary` são opcionais e o objeto raiz guarda campos extras (tolerância a campos
 *   novos do core); mas o contexto do core antigo, sem `period` e sem `signals`, é recusado;
 * - `kind` é string livre, para não quebrar quando o core passar a mandar um kind novo;
 * - sinal malformado é descartado sozinho, sem derrubar o contexto inteiro.
 */
export const insightSignalSchema = z.object({
  id: z.string().min(1).max(120),
  kind: z.string().min(1).max(40),
  severity: z.enum(['high', 'medium', 'low']),
  facts: z.record(z.string(), z.union([z.string(), z.number()])),
  estimatedMonthlySavings: z.number().min(0).optional(),
  target: z.string().min(1).max(30),
});

const nullableNumber = z.number().nullable().optional();

const insightsPeriodSchema = z
  .object({
    today: z.string().optional(),
    dayOfMonth: z.number().optional(),
    daysInMonth: z.number().optional(),
    focus: z.string().optional(),
    label: z.string().min(1),
    from: z.string().optional(),
    to: z.string().optional(),
  })
  .passthrough();

const insightsSummarySchema = z
  .object({
    income: nullableNumber,
    expenses: nullableNumber,
    net: nullableNumber,
    savingsRatePercent: nullableNumber,
    projectedMonthExpenses: nullableNumber,
    avgMonthlyExpenses: nullableNumber,
    monthsOfHistory: nullableNumber,
    transactionCount: nullableNumber,
  })
  .passthrough();

const rawInsightsContextSchema = z
  .object({
    period: insightsPeriodSchema.optional(),
    summary: insightsSummarySchema.optional(),
    signals: z.array(z.unknown()).optional(),
  })
  .passthrough();

export type InsightSignal = z.infer<typeof insightSignalSchema>;
// Só para o tipo: o contexto já com os sinais filtrados.
const _insightsContextSchema = rawInsightsContextSchema.extend({ signals: z.array(insightSignalSchema) });
export type InsightsContext = z.infer<typeof _insightsContextSchema>;

/** O core devolveu algo que nem o parse tolerante aceita. A mensagem não leva o corpo recebido. */
export class InvalidInsightsContextError extends Error {
  constructor() {
    super('core-finance-service devolveu um contexto de insights inválido');
    this.name = 'InvalidInsightsContextError';
  }
}

export function parseInsightsContext(raw: unknown): { context: InsightsContext; discardedSignals: number } {
  const parsed = rawInsightsContextSchema.safeParse(raw);
  if (!parsed.success) {
    throw new InvalidInsightsContextError();
  }
  // Core antigo (sem period e sem signals): recusa em vez de gerar dicas genéricas que apagariam
  // os insights reais do usuário durante um deploy desencontrado.
  if (parsed.data.period === undefined && parsed.data.signals === undefined) {
    throw new InvalidInsightsContextError();
  }

  const rawSignals = parsed.data.signals ?? [];
  const signals = rawSignals.flatMap((signal) => {
    const result = insightSignalSchema.safeParse(signal);
    return result.success ? [result.data] : [];
  });

  return {
    context: { ...parsed.data, signals },
    discardedSignals: rawSignals.length - signals.length,
  };
}

export class CoreFinanceServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs = 15_000;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async getAnalyticsContext(userId: string): Promise<InsightsContext> {
    const url = new URL('/internal/sync/analytics-context', this.baseUrl);
    url.searchParams.set('userId', userId);

    const response = await fetch(url, {
      headers: {
        'x-service-token': signInternalToken('core-finance-service'),
        'x-correlation-id': getLogContext().correlationId,
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`core-finance-service /internal/sync/analytics-context returned ${response.status}`);
    }

    const { context, discardedSignals } = parseInsightsContext(await response.json());
    if (discardedSignals > 0) {
      console.warn(`[FinancialInsights] Contexto com sinais malformados descartados | userId=${userId} descartados=${discardedSignals}`);
    }
    return context;
  }
}

export const coreFinanceServiceClient = new CoreFinanceServiceClient(env.CORE_FINANCE_SERVICE_URL);
