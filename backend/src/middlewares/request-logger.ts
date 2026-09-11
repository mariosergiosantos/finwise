import type { FastifyInstance } from 'fastify';

/**
 * Plugin Fastify para logar detalhes de cada requisição HTTP
 * Registra: método, rota, usuário (se autenticado), tempo de resposta, status code
 */
export async function requestLoggerPlugin(app: FastifyInstance) {
  // Hook onRequest: registra o início da requisição
  app.addHook('onRequest', async (request, reply) => {
    const startTime = Date.now();
    const { method, url, query } = request;

    // Tentar extrair user ID do token JWT (se existir)
    let userId: string | undefined;
    try {
      if (request.user) {
        userId = (request.user as any).sub || (request.user as any).id;
      }
    } catch {
      // Sem user ID disponível
    }

    // Logar início da requisição
    request.log.debug(
      {
        method,
        url,
        query: Object.keys(query as object).length > 0 ? query : undefined,
        userId,
      },
      `${method} ${url} - New request`
    );

    // Armazenar informações na request para uso no hook onSend
    (request as any).startTime = startTime;
    (request as any).logUserId = userId;
  });

  // Hook onSend: loga a resposta com tempo total
  app.addHook('onSend', async (request, reply, payload) => {
    const startTime = (request as any).startTime || Date.now();
    const userId = (request as any).logUserId;
    const duration = Date.now() - startTime;
    const { method, url } = request;
    const statusCode = reply.statusCode;

    // Log estruturado com informações completas
    const logLevel = statusCode >= 400 ? 'warn' : 'info';
    request.log[logLevel](
      {
        method,
        url,
        statusCode,
        responseTime: duration,
        userId,
      },
      `${method} ${url} - Completed with status ${statusCode} in ${duration}ms`
    );

    return payload;
  });
}
