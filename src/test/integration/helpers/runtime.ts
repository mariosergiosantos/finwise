import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '../../../generated/prisma-admin';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
};

let runtime: IntegrationRuntime | null = null;

// Os dois vizinhos HTTP (billing e core-finance) apontam para o mesmo WireMock.
export const WIREMOCK_URL = process.env.BILLING_SERVICE_URL ?? 'http://localhost:8088';

export async function startIntegrationRuntime(): Promise<IntegrationRuntime> {
  if (runtime) return runtime;

  if (process.env.INTEGRATION_EXTERNAL_SERVICES !== 'true') {
    throw new Error(
      'Integration runtime requer INTEGRATION_EXTERNAL_SERVICES=true. Use `npm run test:integration`.',
    );
  }

  jest.resetModules();
  const [{ app }, { adminPrisma }, { redis }] = await Promise.all([
    import('../../../app'),
    import('../../../lib/admin-prisma'),
    import('../../../lib/redis'),
  ]);

  // ioredis com lazyConnect: garante conexao antes do primeiro uso.
  await redis.connect().catch(() => {
    // ja conectado
  });

  await app.ready();
  runtime = { app, prisma: adminPrisma };
  return runtime;
}

export async function resetIntegrationDatabase(prisma: PrismaClient): Promise<void> {
  // Ordem respeitando FK: AdminAuditLog.adminId -> AdminUser.id
  await prisma.$transaction([
    prisma.adminAuditLog.deleteMany(),
    prisma.adminUser.deleteMany(),
  ]);

  // Admin-auth guarda refresh tokens no Redis (admin:refresh:<jti>).
  // Limpamos para que cada teste comece sem residuos.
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
