import type { FastifyRequest, FastifyReply } from 'fastify';
import { randomUUID } from 'crypto';
import { asyncLocalStorage, runWithLogContext } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

/**
 * Middleware que injeta contexto de logging em AsyncLocalStorage
 *
 * Funcionalidades:
 * - Gera correlationId único para cada requisição
 * - Captura userId do token JWT (após verifyJWT middleware)
 * - Captura rota da requisição
 * - Mantém contexto disponível durante toda operação (including async)
 *
 * Ordem de registro em app.ts:
 * 1. request-logger (Fastify built-in)
 * 2. logContext (este middleware)
 * 3. verifyJWT (captura userId)
 * 4. rotas
 */
export async function logContextPlugin(
  fastify: any,
  _options: any
) {
  fastify.addHook('onRequest', async (request: FastifyRequest, reply: FastifyReply) => {
    // Se já tem correlationId (ex: propagado de outro serviço), mantém
    // Caso contrário, gera novo
    const correlationId = (request.headers['x-correlation-id'] as string) || randomUUID();

    // userId virá após o middleware verifyJWT, por enquanto undefined
    const userId = (request as any).user?.sub;

    const logContext: LogContext = {
      correlationId,
      userId,
      route: request.url,
    };

    // Injeta o contexto no AsyncLocalStorage
    // Todos os awaits dentro do handler respeitarão este contexto
    await asyncLocalStorage.run(logContext, () => {
      return Promise.resolve();
    });

    // Também adiciona correlationId ao objeto de request para acesso direto
    (request as any).correlationId = correlationId;

    // Adiciona correlationId no header de resposta para rastreamento cliente
    reply.header('X-Correlation-ID', correlationId);
  });

  // Hook pós-processamento para log de resposta com contexto
  fastify.addHook('onResponse', (request: FastifyRequest, reply: FastifyReply) => {
    const correlationId = (request as any).correlationId;
    const userId = (request as any).user?.sub;

    // Log com contexto completo está disponível aqui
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
