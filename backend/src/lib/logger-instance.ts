import pino from 'pino';
import { AsyncLocalStorage } from 'async_hooks';
import { randomUUID } from 'crypto';
import type { LogContext } from '../types/logging';
import { ContextualLogger } from './logger';

let loggerInstance: pino.Logger | null = null;

/**
 * AsyncLocalStorage para manter contexto de request/operação
 * Captura correlationId, userId, route, etc através de toda operação
 */
export const asyncLocalStorage = new AsyncLocalStorage<LogContext>();

/**
 * Define a instância global de logger
 * Deve ser chamado uma vez quando o app é inicializado
 */
export function setLogger(logger: pino.Logger) {
  loggerInstance = logger;
}

/**
 * Obtém a instância global de logger
 * Lança erro se não foi inicializado
 */
export function getLogger(): pino.Logger {
  if (!loggerInstance) {
    throw new Error('Logger not initialized. Call setLogger first.');
  }
  return loggerInstance;
}

/**
 * Obtém o contexto atual de logging (correlationId, userId, etc)
 * Se não existir, cria um novo com correlationId único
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
 * Define o contexto de logging para a operação atual
 * Executa a função dentro do contexto e preserva dados
 */
export function runWithLogContext<T>(
  context: Partial<LogContext>,
  fn: () => T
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

/**
 * Versão async de runWithLogContext
 */
export async function runWithLogContextAsync<T>(
  context: Partial<LogContext>,
  fn: () => Promise<T>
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

/**
 * Cria um logger contextualizado para um serviço
 * Usado internamente pelo decorator @Logged()
 */
export function createServiceLogger(moduleName: string): ContextualLogger {
  const baseLogger = loggerInstance ?? pino({ enabled: false });
  return new ContextualLogger(baseLogger, moduleName);
}
