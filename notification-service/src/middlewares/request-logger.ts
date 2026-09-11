import type { FastifyInstance } from 'fastify';

export async function requestLoggerPlugin(app: FastifyInstance) {
  app.addHook('onRequest', async (request) => {
    request.startTime = Date.now();
    request.log.debug(
      {
        correlationId: request.correlationId,
        method: request.method,
        url: request.url,
      },
      `${request.method} ${request.url} - New request`,
    );
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const startTime = request.startTime || Date.now();
    const duration = Date.now() - startTime;
    const logLevel = reply.statusCode >= 400 ? 'warn' : 'info';

    request.log[logLevel](
      {
        correlationId: request.correlationId,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        responseTime: duration,
      },
      `${request.method} ${request.url} - Completed with status ${reply.statusCode} in ${duration}ms`,
    );

    return payload;
  });
}

(requestLoggerPlugin as any)[Symbol.for('skip-override')] = true;
