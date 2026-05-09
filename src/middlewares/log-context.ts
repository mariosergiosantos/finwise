import type { FastifyRequest, FastifyReply } from 'fastify';
import { randomUUID } from 'crypto';
import { asyncLocalStorage, runWithLogContextAsync } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

/**
 * Middleware que injeta contexto de logging em AsyncLocalStorage
 */
export async function logContextPlugin(
  fastify: any,
  _options: any
) {
  // Hook que gera o correlationId inicial
  fastify.addHook('onRequest', async (request: any, reply: any) => {
    // Prioriza header, senão gera um UUID novo (evita usar o reqId sequencial do Fastify)
    const correlationId = (request.headers['x-correlation-id'] as string) || randomUUID();
    request.correlationId = correlationId;
    reply.header('X-Correlation-ID', correlationId);
  });

  // A MÁGICA: Hook que intercepta o registro de cada rota e envelopa o handler
  fastify.addHook('onRoute', (routeOptions: any) => {
    const originalHandler = routeOptions.handler;

    // Substitui o handler original por um que roda dentro do context
    // Preservamos o 'this' original e garantimos que o .run() envolva a execução
    routeOptions.handler = function (request: any, reply: any) {
      const correlationId = request.correlationId || randomUUID();
      const userId = request.user?.sub;
      
      const context: LogContext = {
        correlationId,
        userId,
        route: request.url,
      };

      // Armazena no request para acesso em hooks fora do contexto (ex: onResponse)
      request.correlationId = correlationId;
      request.userId = userId;

      // Importante: usar async/await DENTRO do run para manter o contexto assíncrono
      return asyncLocalStorage.run(context, async () => {
        return await originalHandler.call(this, request, reply);
      });
    };
  });

  // Hook pós-processamento para log de resposta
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
      `${request.method} ${request.url} - ${reply.statusCode}`
    );
  });
}

// Isso impede que o Fastify encapsule o plugin, permitindo que os hooks sejam globais
(logContextPlugin as any)[Symbol.for('skip-override')] = true;

/**
 * Helper para executar função dentro do contexto de uma requisição
 * Útil para operações assíncronas que precisam do contexto
 */
export function withLogContext<T>(
  context: Partial<LogContext>,
  fn: () => T
): T {
  const current = asyncLocalStorage.getStore() || { correlationId: randomUUID() };
  const mergedContext: LogContext = {
    ...current,
    ...context,
  };
  return asyncLocalStorage.run(mergedContext, fn);
}
