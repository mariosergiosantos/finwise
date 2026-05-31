import type { FastifyInstance } from 'fastify';

export async function requestLoggerPlugin(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    const startTime = Date.now();
    const { method, url, query } = request;
    const userId = (request.user as any)?.sub || (request.user as any)?.id;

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
    const userId = (request as any).logUserId || (request.user as any)?.sub || (request.user as any)?.id;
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

(requestLoggerPlugin as any)[Symbol.for('skip-override')] = true;
