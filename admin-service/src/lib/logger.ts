import type { FastifyBaseLogger } from 'fastify';
import { getLogContext } from './logger-instance';

type LogData = Record<string, unknown>;

export class ContextualLogger {
  private readonly logger: FastifyBaseLogger;

  constructor(logger: FastifyBaseLogger, context: string) {
    this.logger = logger.child({ module: context });
  }

  private enrichContext(data?: LogData) {
    const { correlationId, userId, operation } = getLogContext();
    return { correlationId, userId, operation, ...(data || {}) };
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
    const start = Date.now();
    try {
      const result = await fn();
      const duration = Date.now() - start;
      const level = duration > 1000 ? 'warn' : 'info';
      this.logger[level](
        { ...this.enrichContext(), operation: operationName, duration },
        `${operationName} completed successfully`,
      );
      return result;
    } catch (error) {
      const duration = Date.now() - start;
      this.logger.error(
        { ...this.enrichContext({ err: error }), operation: operationName, duration },
        `${operationName} failed`,
      );
      throw error;
    }
  }

  success(action: string, details?: LogData) {
    this.logger.info(this.enrichContext(details), `✓ ${action}`);
  }
}

export function createLogger(logger: FastifyBaseLogger, context: string): ContextualLogger {
  return new ContextualLogger(logger, context);
}
