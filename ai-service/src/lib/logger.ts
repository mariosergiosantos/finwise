import type { FastifyBaseLogger } from 'fastify';
import { getLogContext } from './logger-instance';

type LogData = Record<string, unknown>;

export class ContextualLogger {
  private readonly logger: FastifyBaseLogger;

  constructor(logger: FastifyBaseLogger, context: string) {
    this.logger = logger.child({ module: context });
  }

  private enrichContext(data?: LogData) {
    const logContext = getLogContext();

    return {
      correlationId: logContext.correlationId,
      userId: logContext.userId,
      operation: logContext.operation,
      ...(data || {}),
    };
  }

  info(data: LogData | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.info(this.enrichContext(), data);
      return;
    }

    this.logger.info(this.enrichContext(data), message || '');
  }

  debug(data: LogData | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.debug(this.enrichContext(), data);
      return;
    }

    this.logger.debug(this.enrichContext(data), message || '');
  }

  warn(data: LogData | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.warn(this.enrichContext(), data);
      return;
    }

    this.logger.warn(this.enrichContext(data), message || '');
  }

  error(data: LogData | Error | string, message?: string) {
    if (data instanceof Error) {
      this.logger.error(this.enrichContext({ err: data }), message || data.message);
      return;
    }

    if (typeof data === 'string') {
      this.logger.error(this.enrichContext(), data);
      return;
    }

    this.logger.error(this.enrichContext(data), message || '');
  }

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

  operationSync<T>(operationName: string, fn: () => T): T {
    const startTime = Date.now();
    const logContext = getLogContext();

    try {
      this.debug(`Starting: ${operationName}`);
      const result = fn();
      const duration = Date.now() - startTime;
      const level = duration > 500 ? 'warn' : 'debug';

      this.logger[level](
        {
          operation: operationName,
          duration,
          correlationId: logContext.correlationId,
          userId: logContext.userId,
        },
        `${operationName} completed in ${duration}ms`,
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

  success(action: string, details?: LogData) {
    this.info(this.enrichContext(details), `${action} succeeded`);
  }

  pending(action: string, details?: LogData) {
    this.debug(this.enrichContext(details), `${action} pending`);
  }
}

export function createLogger(logger: FastifyBaseLogger, context: string) {
  return new ContextualLogger(logger, context);
}
