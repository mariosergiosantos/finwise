import type pino from 'pino';
import { getLogContext } from './logger-instance';

/**
 * Logger contextualizado: enriquece automaticamente cada log com o
 * correlationId e o userId do contexto da requisição atual (AsyncLocalStorage).
 *
 * Use em services/controllers/workers para que todo log seja correlacionável.
 */
export class ContextualLogger {
  private logger: pino.Logger;
  private context: string;

  constructor(logger: pino.Logger, context: string) {
    this.logger = logger.child({ module: context });
    this.context = context;
  }

  private enrichContext(data?: Record<string, any>) {
    const logContext = getLogContext();
    return {
      correlationId: logContext.correlationId,
      userId: logContext.userId,
      operation: logContext.operation,
      ...(data || {}),
    };
  }

  info(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.info(this.enrichContext(), data);
    } else {
      this.logger.info(this.enrichContext(data), message || '');
    }
  }

  debug(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.debug(this.enrichContext(), data);
    } else {
      this.logger.debug(this.enrichContext(data), message || '');
    }
  }

  warn(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.warn(this.enrichContext(), data);
    } else {
      this.logger.warn(this.enrichContext(data), message || '');
    }
  }

  error(data: Record<string, any> | Error | string, message?: string) {
    if (data instanceof Error) {
      this.logger.error(this.enrichContext({ err: data }), message || data.message);
    } else if (typeof data === 'string') {
      this.logger.error(this.enrichContext(), data);
    } else {
      this.logger.error(this.enrichContext(data), message || '');
    }
  }

  /**
   * Executa uma operação assíncrona medindo a duração e logando início/fim,
   * preservando correlationId/userId.
   */
  async operation<T>(operationName: string, fn: () => Promise<T>): Promise<T> {
    const startTime = Date.now();
    const logContext = getLogContext();

    try {
      this.debug(`Starting: ${operationName}`);
      const result = await fn();
      const duration = Date.now() - startTime;

      const level = duration > 1000 ? 'warn' : 'info';
      this.logger[level](
        {
          operation: operationName,
          duration,
          correlationId: logContext.correlationId,
          userId: logContext.userId,
        },
        `${operationName} completed successfully in ${duration}ms`,
      );

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.error(
        {
          err: error,
          operation: operationName,
          duration,
          correlationId: logContext.correlationId,
          userId: logContext.userId,
        },
        `${operationName} failed after ${duration}ms`,
      );
      throw error;
    }
  }

  success(action: string, details?: Record<string, any>) {
    this.logger.info(this.enrichContext(details), `✓ ${action}`);
  }
}

/**
 * Factory para criar um logger contextualizado a partir de um logger base.
 */
export function createLogger(logger: pino.Logger, context: string) {
  return new ContextualLogger(logger, context);
}
