/**
 * Tipos para o sistema de logging estruturado.
 */

export interface LogContext {
  /**
   * ID único para correlacionar requisições.
   * Mantido durante toda a operação multi-step (inclusive entre serviços).
   */
  correlationId: string;

  /**
   * ID do usuário autenticado (sub do JWT).
   */
  userId?: string;

  /**
   * Rota/endpoint sendo processado.
   */
  route?: string;

  /**
   * Nome da operação em andamento.
   */
  operation?: string;
}

/**
 * Contexto completo de logging com metadata.
 */
export interface LogMetadata extends LogContext {
  module?: string;
  context?: 'service' | 'controller' | 'middleware' | 'util' | 'worker';
  duration?: number;
  timestamp?: string;
}
