import Redis from 'ioredis';
import { env } from '../config/env';

export const redis = new Redis(env.REDIS_URL, {
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

redis.on('error', (error) => {
  if (env.NODE_ENV !== 'test') {
    try {
      // require tardio: o logger pode nao existir no bootstrap inicial e um
      // import estatico criaria ciclo entre redis e logger-instance.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getLogger } = require('./logger-instance');
      getLogger().warn({ error: error.message }, 'Redis connection error');
    } catch {
      // Logger may not be initialized during early bootstrap.
    }
  }
});
