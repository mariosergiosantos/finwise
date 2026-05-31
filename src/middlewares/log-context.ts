import type { FastifyReply, FastifyRequest } from 'fastify';
import { randomUUID } from 'crypto';
import { asyncLocalStorage, runWithLogContext } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

type RequestWithLogContext = FastifyRequest & {
  correlationId?: string;
  userId?: string;
};

export async function logContextPlugin(app: any): Promise<void> {
  app.addHook('onRequest', async (request: RequestWithLogContext, reply: FastifyReply) => {
    const headerValue = request.headers['x-correlation-id'];
    const correlationId = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    const resolvedCorrelationId = correlationId || randomUUID();

    request.correlationId = resolvedCorrelationId;
    reply.header('X-Correlation-ID', resolvedCorrelationId);
  });

  app.addHook('onRoute', (routeOptions: any) => {
    const originalHandler = routeOptions.handler;

    routeOptions.handler = function (request: RequestWithLogContext, reply: FastifyReply) {
      const correlationId = request.correlationId || randomUUID();
      const userId = (request.user as any)?.sub;
      const context: LogContext = {
        correlationId,
        userId,
        route: request.url,
      };

      request.correlationId = correlationId;
      request.userId = userId;

      return asyncLocalStorage.run(context, async () => originalHandler.call(this, request, reply));
    };
  });

  app.addHook('onResponse', (request: RequestWithLogContext, reply: FastifyReply) => {
    const userId = request.userId || (request.user as any)?.sub;

    request.log.debug(
      {
        correlationId: request.correlationId,
        userId,
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
      },
      `${request.method} ${request.url} - ${reply.statusCode}`,
    );
  });
}

(logContextPlugin as any)[Symbol.for('skip-override')] = true;

export function withLogContext<T>(context: Partial<LogContext>, fn: () => T): T {
  return runWithLogContext(context, fn);
}
