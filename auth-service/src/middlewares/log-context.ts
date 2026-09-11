import { randomUUID } from 'crypto';
import { asyncLocalStorage } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

/**
 * Plugin Fastify que injeta o contexto de logging em AsyncLocalStorage.
 *
 * - onRequest: lê o header `x-correlation-id` (ou gera um UUID) e o devolve na
 *   resposta como `X-Correlation-ID`.
 * - onRoute: envelopa o handler de cada rota para rodar dentro do contexto
 *   (correlationId + userId + route), de modo que qualquer log feito durante o
 *   processamento seja correlacionável.
 * - onResponse: loga método, url, status e contexto.
 */
export async function logContextPlugin(fastify: any, _options: any) {
  fastify.addHook('onRequest', async (request: any, reply: any) => {
    // Prioriza o header (propagado pelo gateway/outros serviços); senão gera um.
    const correlationId = (request.headers['x-correlation-id'] as string) || randomUUID();
    request.correlationId = correlationId;
    reply.header('X-Correlation-ID', correlationId);
  });

  fastify.addHook('onRoute', (routeOptions: any) => {
    const originalHandler = routeOptions.handler;
    if (typeof originalHandler !== 'function') {
      return;
    }

    routeOptions.handler = function (request: any, reply: any) {
      const correlationId = request.correlationId || randomUUID();
      const userId = request.user?.sub;

      const context: LogContext = {
        correlationId,
        userId,
        route: request.url,
      };

      // Disponibiliza para hooks fora do contexto (ex.: onResponse).
      request.correlationId = correlationId;
      request.userId = userId;

      return asyncLocalStorage.run(context, async () => {
        return originalHandler.call(this, request, reply);
      });
    };
  });

  fastify.addHook('onResponse', (request: any, reply: any) => {
    const correlationId = request.correlationId;
    const userId = request.userId || request.user?.sub;

    request.log.debug(
      {
        correlationId,
        userId,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
      },
      `${request.method} ${request.url} - ${reply.statusCode}`,
    );
  });
}

// Impede o Fastify de encapsular o plugin, mantendo os hooks globais.
(logContextPlugin as any)[Symbol.for('skip-override')] = true;

/**
 * Executa uma função dentro do contexto de logging atual mesclado com `context`.
 * Útil para operações assíncronas fora do ciclo de uma rota (ex.: workers).
 */
export function withLogContext<T>(context: Partial<LogContext>, fn: () => T): T {
  const current = asyncLocalStorage.getStore() || { correlationId: randomUUID() };
  const merged: LogContext = {
    ...current,
    ...context,
  };
  return asyncLocalStorage.run(merged, fn);
}
