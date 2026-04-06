import type pino from 'pino';

/**
 * Logger utility para criar loggers contextualizados
 * Facilita o logging em serviços, controllers e outras camadas
 */
export class ContextualLogger {
  private logger: pino.Logger;
  private context: string;

  constructor(logger: pino.Logger, context: string) {
    this.logger = logger.child({ module: context });
    this.context = context;
  }

  /**
   * Log de informação
   */
  info(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.info(data);
    } else {
      this.logger.info(data, message || '');
    }
  }

  /**
   * Log de debug (detalhes técnicos)
   */
  debug(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.debug(data);
    } else {
      this.logger.debug(data, message || '');
    }
  }

  /**
   * Log de aviso (situações não ideais mas não críticas)
   */
  warn(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.warn(data);
    } else {
      this.logger.warn(data, message || '');
    }
  }

  /**
   * Log de erro
   */
  error(data: Record<string, any> | Error | string, message?: string) {
    if (data instanceof Error) {
      this.logger.error({ err: data }, message || data.message);
    } else if (typeof data === 'string') {
      this.logger.error(data);
    } else {
      this.logger.error(data, message || '');
    }
  }

  /**
   * Log de operação com duração
   * Útil para rastrear operações que levam tempo (I/O, IA, etc)
   *
   * @example
   * logger.operation('AI categorization', async () => {
   *   return await gemini.categorizeTransactions(items);
   * });
   */
  async operation<T>(
    operationName: string,
    fn: () => Promise<T>
  ): Promise<T> {
    const startTime = Date.now();
    try {
      this.debug(`Starting: ${operationName}`);
      const result = await fn();
      const duration = Date.now() - startTime;

      const level = duration > 1000 ? 'warn' : 'info';
      this.logger[level](
        { operationDuration: duration, operation: operationName },
        `${operationName} completed successfully in ${duration}ms`
      );

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.error(
        {
          err: error,
          operationDuration: duration,
          operation: operationName,
        },
        `${operationName} failed after ${duration}ms`
      );
      throw error;
    }
  }

  /**
   * Log de operação síncrona com duração
   */
  operationSync<T>(operationName: string, fn: () => T): T {
    const startTime = Date.now();
    try {
      this.debug(`Starting: ${operationName}`);
      const result = fn();
      const duration = Date.now() - startTime;

      const level = duration > 500 ? 'warn' : 'debug';
      this.logger[level](
        { operationDuration: duration, operation: operationName },
        `${operationName} completed in ${duration}ms`
      );

      return result;
    } catch (error) {
      const duration = Date.now() - startTime;
      this.error(
        {
          err: error,
          operationDuration: duration,
          operation: operationName,
        },
        `${operationName} failed after ${duration}ms`
      );
      throw error;
    }
  }

  /**
   * Log de execução bem-sucedida de uma ação
   */
  success(action: string, details?: Record<string, any>) {
    this.info(
      { ...details },
      `✓ ${action}`
    );
  }

  /**
   * Log de ação em andamento
   */
  pending(action: string, details?: Record<string, any>) {
    this.debug(
      { ...details },
      `⏳ ${action}`
    );
  }
}

/**
 * Factory function para criar um logger contextualizado
 */
export function createLogger(logger: pino.Logger, context: string) {
  return new ContextualLogger(logger, context);
}
