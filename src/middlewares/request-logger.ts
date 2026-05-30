import type { FastifyInstance } from 'fastify';

/**
 * Plugin Fastify que loga detalhes de cada requisição HTTP:
 * método, rota, usuário (se autenticado), status code e tempo de resposta.
 */
export async function requestLoggerPlugin(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    const startTime = Date.now();
    const { method, url, query } = request;

    let userId: string | undefined;
    if (request.user) {
      userId = (request.user as any).sub || (request.user as any).id;
    }

    request.log.debug(
      {
        method,
        url,
        query: Object.keys(query as object).length > 0 ? query : undefined,
        userId,
        correlationId: (request as any).correlationId,
      },
      `${method} ${url} - New request`,
    );

    (request as any).startTime = startTime;
    (request as any).logUserId = userId;
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const startTime = (request as any).startTime || Date.now();
    const userId = (request as any).logUserId || (request as any).userId;
    const duration = Date.now() - startTime;
    const { method, url } = request;
    const statusCode = reply.statusCode;

    const logLevel = statusCode >= 400 ? 'warn' : 'info';
    request.log[logLevel](
      {
        method,
        url,
        statusCode,
        responseTime: duration,
        userId,
        correlationId: (request as any).correlationId,
      },
      `${method} ${url} - Completed with status ${statusCode} in ${duration}ms`,
    );

    return payload;
  });
}

// Mantém os hooks globais (fora da encapsulação do Fastify), para que o log de
// acesso valha para todas as rotas registradas.
(requestLoggerPlugin as any)[Symbol.for('skip-override')] = true;
