import { createPrivateKey, randomUUID, sign } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

// Achado I5: par de teste fixo, o mesmo que INTERNAL_JWT_PUBLIC_KEYS confia em
// .env.integration para todo emissor — nao e segredo de producao.
const TEST_PRIVATE_KEY_JWK =
  process.env.INTERNAL_JWT_PRIVATE_KEY ??
  '{"crv":"Ed25519","d":"gGBikMKhAruhPUPm41_KDt61mDN4DE0uts-1t9fMD1Q","x":"2bShVYDUpdEVixf_SUMZVZd_7PQnXoWLadp49klU5-Y","kty":"OKP"}';
const testPrivateKey = createPrivateKey({ key: JSON.parse(TEST_PRIVATE_KEY_JWK), format: 'jwk' });

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de teste, simulando um servico emissor arbitrario chamando
 * este servico. Espelha `src/lib/internal-jwt.ts` (achado I5: Ed25519, nao mais HMAC),
 * mas aceita qualquer `iss` (para testar tanto o caminho feliz quanto o 403 de emissor
 * nao autorizado).
 */
function signTestInternalToken(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(JSON.stringify({ iss: issuer, aud: 'billing-service', iat: now, exp: now + 90 }));
  const signature = sign(null, Buffer.from(`${header}.${body}`), testPrivateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Header `x-service-token` com um JWT interno valido, assinado como `issuer`
 * (ex.: `'admin-service'`) — substitui o antigo token estatico compartilhado.
 */
export function internalServiceHeader(issuer: string): { 'x-service-token': string } {
  return { 'x-service-token': signTestInternalToken(issuer) };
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
