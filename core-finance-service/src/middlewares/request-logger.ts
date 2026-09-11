import type { FastifyInstance } from 'fastify';

export async function requestLoggerPlugin(app: FastifyInstance): Promise<void> {
  app.addHook('onRequest', async (request) => {
    const startTime = Date.now();
    const query = request.query as Record<string, unknown>;
    const userId = (request.user as any)?.sub || (request.user as any)?.id;

    request.log.debug(
      {
        method: request.method,
        url: request.url,
        query: Object.keys(query).length > 0 ? query : undefined,
        userId,
        correlationId: (request as any).correlationId,
      },
      `${request.method} ${request.url} - New request`,
    );

    (request as any).startTime = startTime;
    (request as any).logUserId = userId;
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const startTime = (request as any).startTime || Date.now();
    const duration = Date.now() - startTime;
    const userId = (request as any).logUserId || (request.user as any)?.sub || (request.user as any)?.id;
    const logLevel = reply.statusCode >= 400 ? 'warn' : 'info';

    request.log[logLevel](
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTime: duration,
        userId,
        correlationId: (request as any).correlationId,
      },
      `${request.method} ${request.url} - Completed with status ${reply.statusCode} in ${duration}ms`,
    );

    return payload;
  });
}

(requestLoggerPlugin as any)[Symbol.for('skip-override')] = true;
