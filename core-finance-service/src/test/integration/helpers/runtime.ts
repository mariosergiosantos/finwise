import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
};

let runtime: IntegrationRuntime | null = null;

export const WIREMOCK_URL = process.env.AUTH_SERVICE_URL ?? 'http://localhost:8088';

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
  //   goal_contributions -> goals (onDelete Cascade)
  //   goals -> accounts / categories (onDelete SetNull, mas limpamos aqui
  //     para nao vazar metas entre testes)
  //   budgets -> categories
  //   transactions -> categories / imported_files / accounts / recurring_transactions
  //   recurring_transactions -> categories / accounts (depois de transactions, que a referencia)
  //   user_category_visibility -> categories
  //   imported_files (orfaos apos transactions)
  //   accounts (orfas apos transactions; accountId usa onDelete SetNull, mas
  //     limpamos aqui para nao vazar contas entre testes)
  //   categories (self-FK parent_id: deleteMany cobre tudo numa unica operacao)
  await prisma.$transaction([
    prisma.investment.deleteMany(),
    prisma.financing.deleteMany(),
    prisma.goalContribution.deleteMany(),
    prisma.goal.deleteMany(),
    prisma.budget.deleteMany(),
    prisma.transaction.deleteMany(),
    prisma.recurringTransaction.deleteMany(),
    prisma.categorizationRule.deleteMany(),
    prisma.userCategoryVisibility.deleteMany(),
    prisma.importedFile.deleteMany(),
    prisma.creditCardBill.deleteMany(),
    prisma.openFinanceWebhookEvent.deleteMany(),
    prisma.account.deleteMany(),
    prisma.openFinanceConnection.deleteMany(),
    prisma.institution.deleteMany(),
    prisma.category.deleteMany(),
  ]);

  // O billing client cacheia o snapshot de assinatura no Redis por 300s.
  // Limpamos para que cada teste programe seu proprio gate sem residuos.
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
