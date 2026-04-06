import type pino from 'pino';

let loggerInstance: pino.Logger | null = null;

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
