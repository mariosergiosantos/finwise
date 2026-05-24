import type pino from 'pino';
import { env } from './env';

type LoggerOptions = pino.Logger;

const isDevelopment = env.NODE_ENV === 'development';
const isProduction = env.NODE_ENV === 'production';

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

export function createContextLogger(name: string, logger: LoggerOptions) {
  return logger.child({ module: name });
}
