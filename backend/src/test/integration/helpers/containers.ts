import { execFileSync } from 'node:child_process';
import { PostgreSqlContainer, StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { GenericContainer, StartedTestContainer, Wait } from 'testcontainers';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
  postgres?: StartedPostgreSqlContainer;
  redis?: StartedTestContainer;
  wiremock?: StartedTestContainer;
};

let runtime: IntegrationRuntime | null = null;

const aiInsightResponse = JSON.stringify([
  {
    title: 'Ajuste delivery',
    description: 'Revise gastos recorrentes com delivery neste mes.',
    savingsAmount: 120,
    type: 'saving',
  },
  {
    title: 'Reserva em dia',
    description: 'Mantenha aportes mensais para fortalecer a reserva.',
    savingsAmount: 0,
    type: 'tip',
  },
]);

function getPrismaMigrateCommand() {
  return process.platform === 'win32'
    ? { command: 'cmd.exe', args: ['/c', 'npx.cmd', 'prisma', 'migrate', 'deploy'] }
    : { command: 'npx', args: ['prisma', 'migrate', 'deploy'] };
}

async function seedPlans(prisma: PrismaClient): Promise<void> {
  const planDefinitions = [
    {
      type: 'FREE' as const,
      name: 'Gratuito',
      price: 0,
      description: 'Controle financeiro essencial sem custo.',
      features: [
        { featureKey: 'transactions_per_month', limit: 50 },
        { featureKey: 'budgets_active', limit: 3 },
      ],
    },
    {
      type: 'PRO' as const,
      name: 'Pro',
      price: 29,
      description: 'Controle completo com IA e análises avançadas.',
      features: [
        { featureKey: 'transactions_per_month', limit: null },
        { featureKey: 'budgets_active', limit: null },
        { featureKey: 'ai_categorization', limit: null },
        { featureKey: 'invoice_parsing', limit: null },
        { featureKey: 'advanced_analytics', limit: null },
      ],
    },
    {
      type: 'FAMILY' as const,
      name: 'Família',
      price: 49,
      description: 'Tudo do Pro para até 4 membros da família.',
      features: [
        { featureKey: 'transactions_per_month', limit: null },
        { featureKey: 'budgets_active', limit: null },
        { featureKey: 'ai_categorization', limit: null },
        { featureKey: 'invoice_parsing', limit: null },
        { featureKey: 'advanced_analytics', limit: null },
        { featureKey: 'family_members', limit: 4 },
      ],
    },
  ];

  for (const def of planDefinitions) {
    const existing = await prisma.plan.findUnique({ where: { type: def.type } });
    if (!existing) {
      await prisma.plan.create({
        data: {
          name: def.name,
          type: def.type,
          price: def.price,
          description: def.description,
          isActive: true,
          features: { create: def.features },
        },
      });
    }
  }
}

function runPrismaMigrations(databaseUrl: string) {
  const { command, args } = getPrismaMigrateCommand();
  execFileSync(command, args, {
    cwd: process.cwd(),
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
    },
  });
}

async function postWireMockMapping(wiremockUrl: string) {
  const response = await fetch(`${wiremockUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'POST',
        url: '/api/generate',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          model: 'llama3',
          response: aiInsightResponse,
          done: true,
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping failed with status ${response.status}: ${await response.text()}`);
  }
}

export async function startIntegrationRuntime(): Promise<IntegrationRuntime> {
  if (runtime) return runtime;

  process.env.NODE_ENV = 'integration-test';
  process.env.PORT = '3333';
  process.env.ENCRYPTION_KEY = '01234567890123456789012345678901';
  process.env.GEMINI_API_KEY = 'integration-gemini-placeholder';
  process.env.JWT_SECRET = 'integration-jwt-secret-01234567890123456789';
  process.env.OLLAMA_MODEL = 'llama3';
  process.env.AI_PROVIDERS = 'ollama';
  process.env.CORS_ORIGIN = '*';

  if (process.env.INTEGRATION_EXTERNAL_SERVICES === 'true') {
    const databaseUrl = process.env.DATABASE_URL;
    const wiremockUrl = process.env.OLLAMA_HOST;

    if (!databaseUrl || !process.env.REDIS_URL || !wiremockUrl) {
      throw new Error('INTEGRATION_EXTERNAL_SERVICES requires DATABASE_URL, REDIS_URL and OLLAMA_HOST');
    }

    runPrismaMigrations(databaseUrl);
    await postWireMockMapping(wiremockUrl);

    jest.resetModules();
    const [{ app }, { prisma }] = await Promise.all([
      import('../../../app'),
      import('../../../lib/prisma'),
    ]);

    await seedPlans(prisma);
    await app.ready();

    runtime = { app, prisma };
    return runtime;
  }

  let postgres: StartedPostgreSqlContainer | undefined;
  let redis: StartedTestContainer | undefined;
  let wiremock: StartedTestContainer | undefined;

  try {
    postgres = await new PostgreSqlContainer('postgres:16-alpine')
      .withDatabase('finwise_integration')
      .withUsername('postgres')
      .withPassword('postgres')
      .withStartupTimeout(120000)
      .start();

    redis = await new GenericContainer('redis:7-alpine')
      .withExposedPorts(6379)
      .withWaitStrategy(Wait.forLogMessage(/Ready to accept connections/))
      .withStartupTimeout(120000)
      .start();

    wiremock = await new GenericContainer('wiremock/wiremock:3.9.2')
      .withExposedPorts(8080)
      .withWaitStrategy(Wait.forHttp('/__admin', 8080).forStatusCode(200))
      .withStartupTimeout(120000)
      .start();
  } catch (error) {
    await Promise.allSettled([
      wiremock?.stop(),
      redis?.stop(),
      postgres?.stop(),
    ]);
    throw error;
  }

  const databaseUrl = `${postgres.getConnectionUri()}?schema=public`;
  const redisUrl = `redis://${redis.getHost()}:${redis.getMappedPort(6379)}`;
  const wiremockUrl = `http://${wiremock.getHost()}:${wiremock.getMappedPort(8080)}`;

  process.env.DATABASE_URL = databaseUrl;
  process.env.REDIS_URL = redisUrl;
  process.env.OLLAMA_HOST = wiremockUrl;

  runPrismaMigrations(databaseUrl);
  await postWireMockMapping(wiremockUrl);

  jest.resetModules();
  const [{ app }, { prisma }] = await Promise.all([
    import('../../../app'),
    import('../../../lib/prisma'),
  ]);

  await seedPlans(prisma);
  await app.ready();

  runtime = { app, prisma, postgres, redis, wiremock };
  return runtime;
}

export async function resetIntegrationDatabase(prisma: PrismaClient) {
  await prisma.$transaction([
    prisma.aiInsight.deleteMany(),
    prisma.transaction.deleteMany(),
    prisma.budget.deleteMany(),
    prisma.importedFile.deleteMany(),
    prisma.investment.deleteMany(),
    prisma.financing.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.profile.deleteMany(),
    prisma.companyIntelligence.deleteMany(),
    prisma.transactionCache.deleteMany(),
    prisma.category.deleteMany({ where: { isSystem: false, parentId: { not: null } } }),
    prisma.category.deleteMany({ where: { isSystem: false } }),
    prisma.user.deleteMany(),
  ]);
}

export async function stopIntegrationRuntime() {
  if (!runtime) return;

  const { app, prisma, redis, postgres, wiremock } = runtime;
  runtime = null;

  try {
    const { redis: redisClient } = await import('../../../lib/redis');
    redisClient.disconnect();
  } catch {
    // The Redis module may not have been initialized if app import failed.
  }

  await prisma.$disconnect();
  await app.close();
  await Promise.allSettled([
    wiremock?.stop(),
    redis?.stop(),
    postgres?.stop(),
  ]);
}
