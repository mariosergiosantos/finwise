import { randomUUID } from 'crypto';
import { asyncLocalStorage, runWithLogContext } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

function getHeaderValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

export async function logContextPlugin(fastify: any) {
  fastify.addHook('onRequest', async (request: any, reply: any) => {
    const correlationId = getHeaderValue(request.headers['x-correlation-id']) || randomUUID();
    request.correlationId = correlationId;
    reply.header('X-Correlation-ID', correlationId);
  });

  fastify.addHook('onRoute', (routeOptions: any) => {
    const originalHandler = routeOptions.handler;

    if (typeof originalHandler !== 'function') {
      return;
    }

    routeOptions.handler = function wrappedHandler(this: unknown, request: any, reply: any) {
      const correlationId = request.correlationId || randomUUID();
      const userId = request.user?.sub || request.user?.id;
      const context: LogContext = {
        correlationId,
        userId,
        route: request.url,
      };

      request.correlationId = correlationId;
      request.userId = userId;

      return asyncLocalStorage.run(context, async () => {
        return originalHandler.call(this, request, reply);
      });
    };
  });

  fastify.addHook('onResponse', (request: any, reply: any) => {
    request.log.debug(
      {
        correlationId: request.correlationId,
        userId: request.userId || request.user?.sub || request.user?.id,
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
