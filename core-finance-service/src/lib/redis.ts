import Redis from 'ioredis';
import { env } from '../config/env';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

redis.on('error', (error) => {
  if (env.NODE_ENV !== 'test') {
    console.warn('[Redis] connection error:', error.message);
  }
});
