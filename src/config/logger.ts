import type pino from 'pino';
import { env } from './env';

type LoggerOptions = pino.Logger;

const isDevelopment = env.NODE_ENV === 'development';
const isProduction = env.NODE_ENV === 'production';

/**
 * Configuração padrão do Pino para o projeto
 * Estrutura de logs para desenvolvimento e produção
 */
export const pinoConfig = {
  level: isDevelopment ? 'debug' : isProduction ? 'info' : 'warn',
  transport: isDevelopment
    ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
          singleLine: false,
        },
      }
    : undefined,
};

/**
 * Função auxiliar para criar um logger com contexto
 * @param name - Nome do serviço/módulo para identificação nos logs
 * @param logger - Logger base do Fastify
 * @returns Logger com contexto
 */
export function createContextLogger(name: string, logger: LoggerOptions) {
  return logger.child({ module: name });
}

/**
 * Função para registrar operações com duração
 * Útil para operações que levam tempo (I/O, IA, etc)
 */
export function logDuration(
  logger: LoggerOptions,
  operation: string,
  duration: number
) {
  const level = duration > 1000 ? 'warn' : 'info';
  logger[level](
    { operationDuration: duration, operation },
    `${operation} completed in ${duration}ms`
  );
}
