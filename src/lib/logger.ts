import type pino from 'pino';
import { getLogContext } from './logger-instance';

export class ContextualLogger {
  private logger: pino.Logger;

  constructor(logger: pino.Logger, context: string) {
    this.logger = logger.child({ module: context });
  }

  private enrichContext(data?: Record<string, unknown>) {
    const context = getLogContext();

    return {
      correlationId: context.correlationId,
      userId: context.userId,
      operation: context.operation,
      ...(data || {}),
    };
  }

  info(data: Record<string, unknown> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.info(this.enrichContext(), data);
      return;
    }

    this.logger.info(this.enrichContext(data), message || '');
  }

  debug(data: Record<string, unknown> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.debug(this.enrichContext(), data);
      return;
    }

    this.logger.debug(this.enrichContext(data), message || '');
  }

  warn(data: Record<string, unknown> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.warn(this.enrichContext(), data);
      return;
    }

    this.logger.warn(this.enrichContext(data), message || '');
  }

  error(data: Record<string, unknown> | Error | string, message?: string) {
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
    const startedAt = Date.now();
    const context = getLogContext();

    try {
      this.debug(`Starting: ${operationName}`);
      const result = await fn();
      const duration = Date.now() - startedAt;

      this.logger.info({
        operation: operationName,
        duration,
        correlationId: context.correlationId,
        userId: context.userId,
      }, `${operationName} completed successfully in ${duration}ms`);

      return result;
    } catch (error) {
      const duration = Date.now() - startedAt;
      this.error({
        err: error,
        operation: operationName,
        duration,
        correlationId: context.correlationId,
        userId: context.userId,
      }, `${operationName} failed after ${duration}ms`);
      throw error;
    }
  }
}
