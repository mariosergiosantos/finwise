import type pino from 'pino';

let loggerInstance: pino.Logger | null = null;

export function setLogger(logger: pino.Logger) {
  loggerInstance = logger;
}

export function getLogger(): pino.Logger {
  if (!loggerInstance) {
    throw new Error('Logger not initialized. Call setLogger first.');
  }

  return loggerInstance;
}
