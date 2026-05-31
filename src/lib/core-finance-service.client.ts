import { env } from '../config/env';
import { getLogContext } from './logger-instance';

export interface InsightsContext {
  summary: Record<string, unknown>;
  subscriptions: unknown[];
  budgets_variance: unknown[];
  recent_transactions: unknown[];
}

export class CoreFinanceServiceClient {
  private readonly baseUrl: string;
  private readonly serviceToken: string;
  private readonly timeoutMs = 15_000;

  constructor(baseUrl: string, serviceToken: string) {
    this.baseUrl = baseUrl;
    this.serviceToken = serviceToken;
  }

  async getAnalyticsContext(userId: string): Promise<InsightsContext> {
    const url = new URL('/internal/sync/analytics-context', this.baseUrl);
    url.searchParams.set('userId', userId);

    const response = await fetch(url, {
      headers: {
        'x-service-token': this.serviceToken,
        'x-correlation-id': getLogContext().correlationId,
      },
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`core-finance-service /internal/sync/analytics-context returned ${response.status}`);
    }

    return response.json() as Promise<InsightsContext>;
  }
}

export const coreFinanceServiceClient = new CoreFinanceServiceClient(
  env.CORE_FINANCE_SERVICE_URL,
  env.SERVICE_TOKEN,
);
