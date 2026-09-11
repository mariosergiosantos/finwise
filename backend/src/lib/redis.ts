import Redis from 'ioredis';
import { env } from '../config/env';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

redis.on('error', (err) => {
  if (env.NODE_ENV !== 'test') {
    try {
      const { getLogger } = require('./logger-instance');
      getLogger().warn({ error: err.message }, 'Redis connection error');
    } catch {
      // Logger may not be initialized during early bootstrap.
    }
  }
});
