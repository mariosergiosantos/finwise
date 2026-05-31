import Redis from 'ioredis';
import { env } from '../config/env';
import { createServiceLogger } from './logger-instance';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

redis.on('error', (error) => {
  if (env.NODE_ENV !== 'test') {
    createServiceLogger('redis').warn({ err: error }, 'Redis connection error');
  }
});
