import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import type { FastifyBaseLogger } from 'fastify';
import { ContextualLogger } from './logger';
import type { LogContext } from '../types/logging';

let loggerInstance: FastifyBaseLogger | null = null;

export const asyncLocalStorage = new AsyncLocalStorage<LogContext>();

export function setLogger(logger: FastifyBaseLogger) {
  loggerInstance = logger;
}

export function getLogger(): FastifyBaseLogger {
  if (!loggerInstance) {
    throw new Error('Logger not initialized. Call setLogger first.');
  }

  return loggerInstance;
}

export function getLogContext(): LogContext {
  const existing = asyncLocalStorage.getStore();
  if (existing) {
    return existing;
  }

  return {
    correlationId: randomUUID(),
  };
}

export function runWithLogContext<T>(context: Partial<LogContext>, fn: () => T): T {
  const current = getLogContext();
  const merged: LogContext = {
    correlationId: context.correlationId ?? current.correlationId,
    userId: context.userId ?? current.userId,
    route: context.route ?? current.route,
    operation: context.operation ?? current.operation,
  };
  return asyncLocalStorage.run(merged, fn);
}

export async function runWithLogContextAsync<T>(
  context: Partial<LogContext>,
  fn: () => Promise<T>,
): Promise<T> {
  const current = getLogContext();
  const merged: LogContext = {
    correlationId: context.correlationId ?? current.correlationId,
    userId: context.userId ?? current.userId,
    route: context.route ?? current.route,
    operation: context.operation ?? current.operation,
  };
  return asyncLocalStorage.run(merged, fn);
}

const noop = () => undefined;
const disabledLogger = {
  child: () => disabledLogger,
  trace: noop,
  debug: noop,
  info: noop,
  warn: noop,
  error: noop,
  fatal: noop,
} as unknown as FastifyBaseLogger;

export function createServiceLogger(moduleName: string): ContextualLogger {
  const baseLogger = loggerInstance ?? disabledLogger;
  return new ContextualLogger(baseLogger, moduleName);
}
