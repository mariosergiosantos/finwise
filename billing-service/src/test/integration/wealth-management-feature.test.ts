import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
} from './helpers/runtime';
import { internalServiceHeader, seedPlans } from './helpers/auth';

const WEALTH_FEATURE_ID = 'f0000000-0000-4000-8000-000000000009';
const MIGRATION_SQL = join(
  __dirname,
  '../../../prisma/migrations/20260925000000_add_wealth_management_feature/migration.sql',
);

let app: FastifyInstance;
let prisma: PrismaClient;

/**
 * O `migrate deploy` roda antes do Jest, num banco sem planos. Para provar o vinculo
 * com PRO e FAMILY, reaplicamos a mesma migration depois de semear os planos, como
 * aconteceria no banco de producao (que ja tem os planos).
 */
async function applyWealthMigration(): Promise<void> {
  const statements = readFileSync(MIGRATION_SQL, 'utf8')
    .split(/;\s*$/m)
    .map((chunk) => chunk.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
}

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Migration: feature wealth_management (bug 6)', () => {
  it('o migrate deploy cadastra a feature no catalogo como BOOLEAN, com UUID fixo', async () => {
    const feature = await prisma.feature.findUnique({ where: { key: 'wealth_management' } });

    expect(feature).toMatchObject({
      id: WEALTH_FEATURE_ID,
      label: 'Investimentos e financiamentos',
      type: 'BOOLEAN',
      unit: null,
    });
  });

  it('vincula a feature a PRO e FAMILY, nunca ao FREE, e pode rodar de novo sem duplicar', async () => {
    const plans = await seedPlans(prisma);

    await applyWealthMigration();
    await applyWealthMigration();

    const links = await prisma.planFeature.findMany({
      where: { featureId: WEALTH_FEATURE_ID },
      select: { planId: true, limit: true },
    });
    expect(links.map((link) => link.planId).sort()).toEqual([plans.pro, plans.family].sort());
    expect(links.every((link) => link.limit === null)).toBe(true);
  });

  it('o snapshot interno libera wealth_management para PRO e nao para FREE', async () => {
    const plans = await seedPlans(prisma);
    await applyWealthMigration();
    const proUserId = randomUUID();
    await prisma.userSubscription.create({
      data: { userId: proUserId, planId: plans.pro, status: 'ACTIVE' },
    });

    const pro = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${proUserId}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });
    const free = await app.inject({
      method: 'GET',
      url: `/internal/subscriptions/${randomUUID()}/features`,
      headers: internalServiceHeader('core-finance-service'),
    });

    expect(pro.statusCode).toBe(200);
    expect(pro.json().features).toContainEqual({ featureKey: 'wealth_management', limit: null });
    expect(free.statusCode).toBe(200);
    expect(free.json().features).not.toContainEqual(
      expect.objectContaining({ featureKey: 'wealth_management' }),
    );
  });
});
