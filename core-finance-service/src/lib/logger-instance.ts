import pino from 'pino';
import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import type { LogContext } from '../types/logging';
import { ContextualLogger } from './logger';

let loggerInstance: pino.Logger | null = null;

export const asyncLocalStorage = new AsyncLocalStorage<LogContext>();

export function setLogger(logger: pino.Logger) {
  loggerInstance = logger;
}

export function getLogger(): pino.Logger {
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

  return { correlationId: randomUUID() };
}

export function runWithLogContext<T>(
  context: Partial<LogContext>,
  fn: () => T,
): T {
  const current = getLogContext();
  const mergedContext: LogContext = {
    correlationId: context.correlationId ?? current.correlationId,
    userId: context.userId ?? current.userId,
    route: context.route ?? current.route,
    operation: context.operation ?? current.operation,
  };

  return asyncLocalStorage.run(mergedContext, fn);
}

export async function runWithLogContextAsync<T>(
  context: Partial<LogContext>,
  fn: () => Promise<T>,
): Promise<T> {
  const current = getLogContext();
  const mergedContext: LogContext = {
    correlationId: context.correlationId ?? current.correlationId,
    userId: context.userId ?? current.userId,
    route: context.route ?? current.route,
    operation: context.operation ?? current.operation,
  };

  return asyncLocalStorage.run(mergedContext, fn);
}

export function createServiceLogger(moduleName: string): ContextualLogger {
  const baseLogger = loggerInstance ?? pino({ enabled: false });
  return new ContextualLogger(baseLogger, moduleName);
}
