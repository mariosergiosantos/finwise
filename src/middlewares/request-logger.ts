import type { FastifyInstance } from 'fastify';

export async function requestLoggerPlugin(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    const startTime = Date.now();
    const userId = (request.user as any)?.sub || (request.user as any)?.id;

    request.log.debug(
      {
        correlationId: (request as any).correlationId,
        method: request.method,
        url: request.url,
        query: Object.keys(request.query as object).length > 0 ? request.query : undefined,
        userId,
      },
      `${request.method} ${request.url} - New request`,
    );

    (request as any).startTime = startTime;
    (request as any).logUserId = userId;
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const startTime = (request as any).startTime || Date.now();
    const userId = (request as any).logUserId || (request.user as any)?.sub || (request.user as any)?.id;
    const duration = Date.now() - startTime;
    const logLevel = reply.statusCode >= 400 ? 'warn' : 'info';

    request.log[logLevel](
      {
        correlationId: (request as any).correlationId,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTime: duration,
        userId,
      },
      `${request.method} ${request.url} - Completed with status ${reply.statusCode} in ${duration}ms`,
    );

    return payload;
  });
}

(requestLoggerPlugin as any)[Symbol.for('skip-override')] = true;
