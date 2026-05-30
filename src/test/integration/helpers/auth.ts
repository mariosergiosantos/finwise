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

/**
 * Semeia os três planos canônicos (FREE/PRO/FAMILY) com features e devolve seus ids.
 */
export async function seedPlans(prisma: PrismaClient): Promise<{
  free: string;
  pro: string;
  family: string;
}> {
  const free = await prisma.plan.create({
    data: {
      name: 'Gratuito',
      type: 'FREE',
      price: 0,
      isActive: true,
      features: {
        create: [
          { featureKey: 'transactions_per_month', limit: 50 },
          { featureKey: 'budgets_active', limit: 3 },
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
          { featureKey: 'transactions_per_month', limit: null },
          { featureKey: 'budgets_active', limit: null },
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
          { featureKey: 'transactions_per_month', limit: null },
          { featureKey: 'budgets_active', limit: null },
          { featureKey: 'family_members', limit: 4 },
        ],
      },
    },
  });

  return { free: free.id, pro: pro.id, family: family.id };
}
