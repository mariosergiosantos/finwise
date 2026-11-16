import { env } from '../config/env';
import { signInternalToken } from './internal-jwt';
import { getLogContext } from './logger-instance';

/** Erro HTTP de um servico de dados ao executar uma ferramenta do chat. */
export class ToolHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ToolHttpError';
  }
}

/**
 * Cliente das ferramentas de consulta (`/internal/ai-tools/*`) do core-finance e do wealth.
 * Autentica com JWT interno Ed25519 de curta duracao; o `userId` e o `scope` seguem no corpo,
 * ja validados pelo orquestrador, e o servico de dados os revalida (`resolveDataScope`).
 */
export class ToolsHttpClient {
  constructor(
    private readonly baseUrl: string,
    private readonly audience: string,
    private readonly timeoutMs = 10_000,
  ) {}

  async post(path: string, body: Record<string, unknown>): Promise<unknown> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-service-token': signInternalToken(this.audience),
        'x-correlation-id': getLogContext().correlationId,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => undefined)) as { message?: unknown } | undefined;
      const message = typeof payload?.message === 'string' ? payload.message : `${this.audience} returned ${response.status}`;
      throw new ToolHttpError(response.status, message);
    }

    return response.json();
  }
}

export const financeToolsClient = new ToolsHttpClient(env.CORE_FINANCE_SERVICE_URL, 'core-finance-service');

/** `null` quando WEALTH_SERVICE_URL nao esta configurada: as ferramentas de patrimonio ficam de fora. */
export const wealthToolsClient = env.WEALTH_SERVICE_URL ? new ToolsHttpClient(env.WEALTH_SERVICE_URL, 'wealth-service') : null;
