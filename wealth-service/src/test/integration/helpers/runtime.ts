import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
};

let runtime: IntegrationRuntime | null = null;

/** WireMock que faz o papel do billing-service (mesma base do BILLING_SERVICE_URL). */
export const WIREMOCK_URL = process.env.BILLING_SERVICE_URL ?? 'http://localhost:8088';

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

  // ioredis com lazyConnect: garante conexao antes do primeiro flushdb.
  await redis.connect().catch(() => {
    // ja conectado
  });

  await app.ready();
  runtime = { app, prisma };
  return runtime;
}

export async function resetIntegrationDatabase(prisma: PrismaClient): Promise<void> {
  // Ordem respeitando FKs:
  //   institution_products -> institutions (onDelete: Cascade, mas limpamos explicito)
  //   investments / financings sao independentes.
  await prisma.$transaction([
    prisma.institutionProduct.deleteMany(),
    prisma.institution.deleteMany(),
    prisma.investment.deleteMany(),
    prisma.financing.deleteMany(),
  ]);

  try {
    const { redis } = await import('../../../lib/redis');
    await redis.flushdb();
  } catch {
    // Redis pode nao estar inicializado se o app falhou ao importar.
  }
}

export async function stopIntegrationRuntime(): Promise<void> {
  if (!runtime) return;
  const { app, prisma } = runtime;
  runtime = null;

  try {
    const { redis } = await import('../../../lib/redis');
    redis.disconnect();
  } catch {
    // ignore
  }

  await prisma.$disconnect();
  await app.close();
}
