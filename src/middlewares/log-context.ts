import { randomUUID } from 'crypto';
import { asyncLocalStorage } from '../lib/logger-instance';
import type { LogContext } from '../types/logging';

function getHeaderValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export async function logContextPlugin(fastify: any) {
  fastify.addHook('onRequest', async (request: any, reply: any) => {
    const correlationId = getHeaderValue(request.headers['x-correlation-id']) || randomUUID();
    request.correlationId = correlationId;
    reply.header('X-Correlation-ID', correlationId);
  });

  fastify.addHook('onRoute', (routeOptions: any) => {
    const originalHandler = routeOptions.handler;

    if (typeof originalHandler !== 'function') return;

    routeOptions.handler = function wrappedHandler(this: unknown, request: any, reply: any) {
      const correlationId = request.correlationId || randomUUID();
      const context: LogContext = {
        correlationId,
        route: request.url,
      };

      request.correlationId = correlationId;

      return asyncLocalStorage.run(context, async () => originalHandler.call(this, request, reply));
    };
  });
}

(logContextPlugin as any)[Symbol.for('skip-override')] = true;
