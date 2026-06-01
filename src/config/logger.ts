import { env } from './env';

const isDevelopment = env.NODE_ENV === 'development';
const isProduction = env.NODE_ENV === 'production';

export const pinoConfig = {
  level: isDevelopment ? 'debug' : isProduction ? 'info' : 'warn',
};
