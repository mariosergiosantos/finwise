import type { FastifyRequest, FastifyReply } from 'fastify';

/**
 * Middleware para logar detalhes de cada requisição HTTP
 * Registra: método, rota, usuário (se autenticado), tempo de resposta, status code
 */
export async function requestLoggerMiddleware(
  request: FastifyRequest,
  reply: FastifyReply
) {
  const startTime = Date.now();
  const { method, url, path, query } = request;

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
      path,
      query: Object.keys(query).length > 0 ? query : undefined,
      userId,
    },
    `${method} ${path} - New request`
  );

  // Hook para capturar resposta e logar tempo total
  reply.addHook('onSend', async (req, rep, payload) => {
    const duration = Date.now() - startTime;
    const statusCode = rep.statusCode;

    // Log estruturado com informações completas
    const logLevel = statusCode >= 400 ? 'warn' : 'info';
    req.log[logLevel](
      {
        method,
        path,
        statusCode,
        responseTime: duration,
        userId,
      },
      `${method} ${path} - Completed with status ${statusCode} in ${duration}ms`
    );

    return payload;
  });
}
