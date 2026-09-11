import type pino from 'pino';
import { getLogContext } from './logger-instance';

/**
 * Logger utility para criar loggers contextualizados
 * Facilita o logging em serviços, controllers e outras camadas
 *
 * Suporta:
 * - Logging estruturado com contexto automático
 * - Performance tracking com operation() e operationSync()
 * - Auto-inclusion de correlationId e userId
 * - Métodos de conveniência: success(), pending(), etc
 */
export class ContextualLogger {
  private logger: pino.Logger;
  private context: string;

  constructor(logger: pino.Logger, context: string) {
    this.logger = logger.child({ module: context });
    this.context = context;
  }

  /**
   * Obtém o contexto de log atual (correlationId, userId, etc)
   * Enriquece o contexto de log global
   */
  private enrichContext(data?: Record<string, any>) {
    const logContext = getLogContext();
    return {
      correlationId: logContext.correlationId,
      userId: logContext.userId,
      operation: logContext.operation,
      ...(data || {}),
    };
  }

  /**
   * Log de informação
   */
  info(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.info({ ...this.enrichContext() }, data);
    } else {
      const enriched = this.enrichContext(data);
      this.logger.info(enriched, message || '');
    }
  }

  /**
   * Log de debug (detalhes técnicos)
   */
  debug(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.debug({ ...this.enrichContext() }, data);
    } else {
      const enriched = this.enrichContext(data);
      this.logger.debug(enriched, message || '');
    }
  }

  /**
   * Log de aviso (situações não ideais mas não críticas)
   */
  warn(data: Record<string, any> | string, message?: string) {
    if (typeof data === 'string') {
      this.logger.warn({ ...this.enrichContext() }, data);
    } else {
      const enriched = this.enrichContext(data);
      this.logger.warn(enriched, message || '');
    }
  }

  /**
   * Log de erro
   * Auto-incluem stack trace e contexto
   */
  error(data: Record<string, any> | Error | string, message?: string) {
    if (data instanceof Error) {
      const enriched = this.enrichContext({ err: data });
      this.logger.error(enriched, message || data.message);
    } else if (typeof data === 'string') {
      const enriched = this.enrichContext();
      this.logger.error(enriched, data);
    } else {
      const enriched = this.enrichContext(data);
      this.logger.error(enriched, message || '');
    }
  }

  /**
   * Log de operação com duração (async)
   * Auto-captura correlationId, duration e performance metrics
   *
   * @example
   * await logger.operation('AI categorization', async () => {
   *   return await gemini.categorizeTransactions(items);
   * });
   */
  async operation<T>(
    operationName: string,
    fn: () => Promise<T>
  ): Promise<T> {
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
        `${operationName} completed successfully in ${duration}ms`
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
        `${operationName} failed after ${duration}ms`
      );
      throw error;
    }
  }

  /**
   * Log de operação síncrona com duração
   * Auto-captura correlationId e performance metrics
   */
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
        `${operationName} completed in ${duration}ms`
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
        `${operationName} failed after ${duration}ms`
      );
      throw error;
    }
  }

  /**
   * Log de execução bem-sucedida de uma ação
   * Usa emoji para destacar
   */
  success(action: string, details?: Record<string, any>) {
    const enriched = this.enrichContext(details);
    this.info(enriched, `✓ ${action}`);
  }

  /**
   * Log de ação em andamento
   * Usa emoji para destaque visual
   */
  pending(action: string, details?: Record<string, any>) {
    const enriched = this.enrichContext(details);
    this.debug(enriched, `⏳ ${action}`);
  }
}

/**
 * Factory function para criar um logger contextualizado
 * @deprecated Use o decorator @Logged() em serviços
 */
export function createLogger(logger: pino.Logger, context: string) {
  return new ContextualLogger(logger, context);
}
