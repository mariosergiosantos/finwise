import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { stubAuthUserNotFound, stubNotificationServiceAccept } from './wiremock';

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

  // Stub padrão do auth-service: lookup por e-mail desconhecido devolve 404.
  // Testes que precisam de um usuário existente registram um stub mais específico.
  await stubAuthUserNotFound(process.env.AUTH_SERVICE_URL!);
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
  // Ordem respeitando FKs:
  //   coupon_redemptions -> coupons -> promotions
  //   family_members -> family_groups
  //   payment_events / invoices (sem FK) -> checkout_sessions -> user_subscriptions -> plan_features -> plans
  await prisma.$transaction([
    prisma.couponRedemption.deleteMany(),
    prisma.coupon.deleteMany(),
    prisma.promotion.deleteMany(),
    prisma.familyMember.deleteMany(),
    prisma.familyGroup.deleteMany(),
    prisma.paymentEvent.deleteMany(),
    prisma.invoice.deleteMany(),
    prisma.checkoutSession.deleteMany(),
    prisma.userSubscription.deleteMany(),
    prisma.planFeature.deleteMany(),
    prisma.plan.deleteMany(),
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
