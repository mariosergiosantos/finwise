import type pino from 'pino';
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

export function createServiceLogger(moduleName: string): ContextualLogger {
  return new ContextualLogger(getLogger(), moduleName);
}
