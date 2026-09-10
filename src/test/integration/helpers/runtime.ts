import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { registerBillingSnapshotStub, stubNotificationServiceAccept } from './wiremock';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
};

let runtime: IntegrationRuntime | null = null;

export async function startIntegrationRuntime(): Promise<IntegrationRuntime> {
  if (runtime) return runtime;

  if (process.env.INTEGRATION_EXTERNAL_SERVICES !== 'true') {
    throw new Error(
      'Integration runtime requer INTEGRATION_EXTERNAL_SERVICES=true. Use `npm run test:integration`.',
    );
  }

  // Stub padrão do billing-service: plano PRO (discrimina do fallback FREE).
  await registerBillingSnapshotStub(process.env.BILLING_SERVICE_URL!, {
    planType: 'PRO',
    effectivePlanType: 'PRO',
    status: 'ACTIVE',
    features: [
      { featureKey: 'transactions_per_month', limit: null },
      { featureKey: 'budgets_active', limit: null },
    ],
  });

  await stubNotificationServiceAccept(process.env.NOTIFICATION_SERVICE_URL!);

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
  await prisma.$transaction([
    prisma.dataExportRequest.deleteMany(),
    prisma.consentLog.deleteMany(),
    prisma.userConsent.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.profile.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  try {
    const { redis } = await import('../../../lib/redis');
    await redis.flushdb();
  } catch {
    // Redis pode não estar inicializado se o app falhou ao importar.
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
