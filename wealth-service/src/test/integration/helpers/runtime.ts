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
  const [{ app }, { prisma }] = await Promise.all([
    import('../../../app'),
    import('../../../lib/prisma'),
  ]);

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
}

export async function stopIntegrationRuntime(): Promise<void> {
  if (!runtime) return;
  const { app, prisma } = runtime;
  runtime = null;

  await prisma.$disconnect();
  await app.close();
}
