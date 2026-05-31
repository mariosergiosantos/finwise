import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import pino from 'pino';
import { ContextualLogger } from './logger';
import type { LogContext } from '../types/logging';

let loggerInstance: pino.Logger | null = null;

/**
 * AsyncLocalStorage que mantém o contexto de request/operação
 * (correlationId, userId, route) através de toda a cadeia assíncrona.
 */
export const asyncLocalStorage = new AsyncLocalStorage<LogContext>();

/**
 * Define a instância global de logger. Deve ser chamada uma vez na
 * inicialização do app.
 */
export function setLogger(logger: pino.Logger) {
  loggerInstance = logger;
}

/**
 * Obtém a instância global de logger. Lança erro se não foi inicializada.
 */
export function getLogger(): pino.Logger {
  if (!loggerInstance) {
    throw new Error('Logger not initialized. Call setLogger first.');
  }

  return loggerInstance;
}

/**
 * Obtém o contexto de logging atual (correlationId, userId, ...).
 * Se não existir, cria um novo com correlationId único.
 */
export function getLogContext(): LogContext {
  const existing = asyncLocalStorage.getStore();
  if (existing) {
    return existing;
  }

  return {
    correlationId: randomUUID(),
  };
}

/**
 * Executa a função dentro de um contexto mesclado com o atual.
 */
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

/**
 * Versão assíncrona de runWithLogContext.
 */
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

/**
 * Cria um logger contextualizado para um módulo/serviço.
 */
export function createServiceLogger(moduleName: string): ContextualLogger {
  const baseLogger = loggerInstance ?? pino({ enabled: false });
  return new ContextualLogger(baseLogger, moduleName);
}
