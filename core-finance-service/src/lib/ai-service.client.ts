import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

export interface AiTransaction {
  description: string;
  amount: number;
  date?: string | null;
  type?: 'income' | 'expense';
}

export interface AiCategory {
  id: string;
  name: string;
  parent_id?: string | null;
  /** Tipo que a categoria aceita; ausente = serve para receita e despesa. */
  transaction_type?: 'income' | 'expense' | null;
}

export interface AiCategorizedResult {
  description: string;
  amount: number;
  date?: string | null;
  type?: 'income' | 'expense';
  categoryId?: string;
  categoryName: string;
  subCategoryId?: string;
  subCategoryName?: string;
  confidence: number;
  source?: string;
}

export interface AiExtractedTransaction {
  description: string;
  amount: number;
  date?: string;
}

export interface AiFinancialInsight {
  id: string;
  userId: string;
  title: string;
  description: string;
  savingsAmount: number;
  type: string;
  createdAt: string;
}

export class AiServiceClient {
  private readonly baseUrl: string;
  private readonly timeoutMs = 15_000;
  // Categorizacao em blocos: um extrato grande vira varias chamadas de IA no ai-service
  // (ate AI_CATEGORIZATION_CONCURRENCY em paralelo). O gateway espera 60s nessas rotas.
  private readonly categorizeTimeoutMs = 45_000;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async categorize(
    userId: string,
    transactions: AiTransaction[],
    categories: AiCategory[],
  ): Promise<AiCategorizedResult[]> {
    try {
      const response = await fetch(new URL('/internal/categorize', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': signInternalToken('ai-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        body: JSON.stringify({ userId, transactions, categories }),
        signal: AbortSignal.timeout(this.categorizeTimeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service /categorize returned ${response.status}`);
      }

      const data = (await response.json()) as { results: AiCategorizedResult[] };
      return data.results;
    } catch (err) {
      console.warn(
        '[AiServiceClient] categorize falhou — usando fallback Outros:',
        err instanceof Error ? err.message : String(err),
      );
      return transactions.map((t) => ({
        ...t,
        categoryName: 'Outros',
        subCategoryName: 'Outros/Não Classificado',
        confidence: 0,
      }));
    }
  }

  async extractTransactions(userId: string, text: string): Promise<AiExtractedTransaction[]> {
    try {
      const response = await fetch(new URL('/internal/extract', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': signInternalToken('ai-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        body: JSON.stringify({ userId, text }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service /extract returned ${response.status}`);
      }

      const data = (await response.json()) as { transactions: AiExtractedTransaction[] };
      return data.transactions;
    } catch (err) {
      console.warn(
        '[AiServiceClient] extractTransactions falhou — retornando array vazio:',
        err instanceof Error ? err.message : String(err),
      );
      return [];
    }
  }

  async generateFinancialInsights(
    userId: string,
    context: Record<string, unknown>,
  ): Promise<AiFinancialInsight[]> {
    try {
      const response = await fetch(new URL('/internal/financial-insights', this.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-service-token': signInternalToken('ai-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        body: JSON.stringify({ userId, context }),
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service POST /financial-insights returned ${response.status}`);
      }

      const data = (await response.json()) as { insights: AiFinancialInsight[] };
      return data.insights;
    } catch (err) {
      console.warn(
        '[AiServiceClient] generateFinancialInsights falhou — retornando array vazio:',
        err instanceof Error ? err.message : String(err),
      );
      return [];
    }
  }

  async getFinancialInsights(userId: string): Promise<AiFinancialInsight[]> {
    try {
      const url = new URL('/internal/financial-insights', this.baseUrl);
      url.searchParams.set('userId', userId);

      const response = await fetch(url, {
        headers: {
          'x-service-token': signInternalToken('ai-service'),
          'x-correlation-id': getLogContext().correlationId,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      });

      if (!response.ok) {
        throw new Error(`ai-service GET /financial-insights returned ${response.status}`);
      }

      const data = (await response.json()) as { insights: AiFinancialInsight[] };
      return data.insights;
    } catch (err) {
      console.warn(
        '[AiServiceClient] getFinancialInsights falhou — retornando array vazio:',
        err instanceof Error ? err.message : String(err),
      );
      return [];
    }
  }
}

export const aiServiceClient = new AiServiceClient(env.IA_SERVICE_URL);

// Aliases de compatibilidade para módulos que usavam transactions.ai.service.ts
export type ExistingCategory = AiCategory;
export type ExtractedTransaction = AiExtractedTransaction;
