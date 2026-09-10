import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

const SERVICE_TOKEN = process.env.SERVICE_TOKEN ?? 'integration-service-token-0123456789';

export function serviceHeader(): { 'x-service-token': string } {
  return { 'x-service-token': SERVICE_TOKEN };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

export type FakeUser = {
  userId: string;
  email: string;
  token: string;
};

/**
 * billing-service não tem cadastro próprio: os usuários vêm do auth-service via JWT.
 * Aqui forjamos um JWT válido (assinado com o JWT_SECRET do app) para `app.inject`.
 */
export function makeUser(app: FastifyInstance, overrides: Partial<{ userId: string; email: string }> = {}): FakeUser {
  const userId = overrides.userId ?? randomUUID();
  const email = overrides.email ?? `user-${userId.slice(0, 8)}@integration.test`;
  const token = app.jwt.sign({ sub: userId, email, planType: 'FREE' });
  return { userId, email, token };
}

const INTEGRATION_FEATURE_CATALOG = [
  { key: 'transactions_per_month', label: 'Transações por mês', type: 'LIMIT' as const, unit: 'transações/mês', sortOrder: 1 },
  { key: 'budgets_active', label: 'Orçamentos ativos', type: 'LIMIT' as const, unit: 'orçamentos', sortOrder: 2 },
  { key: 'family_members', label: 'Membros da família', type: 'LIMIT' as const, unit: 'membros', sortOrder: 6 },
  { key: 'accounts_active', label: 'Contas ativas', type: 'LIMIT' as const, unit: 'contas', sortOrder: 7 },
  { key: 'goals_active', label: 'Metas ativas', type: 'LIMIT' as const, unit: 'metas', sortOrder: 8 },
];

/**
 * Garante o catálogo mestre de features usado pelos planos de teste.
 */
async function seedFeatureCatalog(prisma: PrismaClient): Promise<void> {
  for (const f of INTEGRATION_FEATURE_CATALOG) {
    await prisma.feature.upsert({
      where: { key: f.key },
      update: { label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
      create: { key: f.key, label: f.label, type: f.type, unit: f.unit, sortOrder: f.sortOrder },
    });
  }
}

/**
 * Semeia os três planos canônicos (FREE/PRO/FAMILY) com features e devolve seus ids.
 */
export async function seedPlans(prisma: PrismaClient): Promise<{
  free: string;
  pro: string;
  family: string;
}> {
  await seedFeatureCatalog(prisma);

  const free = await prisma.plan.create({
    data: {
      name: 'Gratuito',
      type: 'FREE',
      price: 0,
      isActive: true,
      features: {
        create: [
          { feature: { connect: { key: 'transactions_per_month' } }, limit: 50 },
          { feature: { connect: { key: 'budgets_active' } }, limit: 3 },
          { feature: { connect: { key: 'accounts_active' } }, limit: 2 },
          { feature: { connect: { key: 'goals_active' } }, limit: 2 },
        ],
      },
    },
  });

  const pro = await prisma.plan.create({
    data: {
      name: 'Pro',
      type: 'PRO',
      price: 19.9,
      isActive: true,
      features: {
        create: [
          { feature: { connect: { key: 'transactions_per_month' } }, limit: null },
          { feature: { connect: { key: 'budgets_active' } }, limit: null },
          { feature: { connect: { key: 'accounts_active' } }, limit: null },
          { feature: { connect: { key: 'goals_active' } }, limit: null },
        ],
      },
    },
  });

  const family = await prisma.plan.create({
    data: {
      name: 'Família',
      type: 'FAMILY',
      price: 29.9,
      isActive: true,
      features: {
        create: [
          { feature: { connect: { key: 'transactions_per_month' } }, limit: null },
          { feature: { connect: { key: 'budgets_active' } }, limit: null },
          { feature: { connect: { key: 'accounts_active' } }, limit: null },
          { feature: { connect: { key: 'goals_active' } }, limit: null },
          { feature: { connect: { key: 'family_members' } }, limit: 4 },
        ],
      },
    },
  });

  return { free: free.id, pro: pro.id, family: family.id };
}
