import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import type Redis from 'ioredis';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
  redis: Redis;
};

let runtime: IntegrationRuntime | null = null;

export async function startIntegrationRuntime(): Promise<IntegrationRuntime> {
  if (runtime) return runtime;

  if (process.env.INTEGRATION_EXTERNAL_SERVICES !== 'true') {
    throw new Error(
      'Integration runtime requer INTEGRATION_EXTERNAL_SERVICES=true. Use `npm run test:integration`.',
    );
  }

  jest.resetModules();
  const [{ app }, { prisma }, { redis }] = await Promise.all([
    import('../../../app'),
    import('../../../lib/prisma'),
    import('../../../lib/redis'),
  ]);

  await app.ready();
  await redis.connect();
  runtime = { app, prisma, redis };
  return runtime;
}

export async function resetIntegrationState(prisma: PrismaClient, redis: Redis): Promise<void> {
  await prisma.$transaction([
    prisma.notificationDeliveryAttempt.deleteMany(),
    prisma.notification.deleteMany(),
  ]);
  await redis.flushdb();
}

export async function stopIntegrationRuntime(): Promise<void> {
  if (!runtime) return;
  const { app, prisma, redis } = runtime;
  runtime = null;

  redis.disconnect();
  await prisma.$disconnect();
  await app.close();
}
