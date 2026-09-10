import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';

const INTERNAL_JWT_SECRET = process.env.INTERNAL_JWT_SECRET ?? 'integration-internal-jwt-secret-0123456789ab';

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de teste, simulando um servico emissor arbitrario chamando
 * este servico. Espelha `src/lib/internal-jwt.ts`, mas aceita qualquer `iss` (para
 * testar tanto o caminho feliz quanto o 403 de emissor nao autorizado).
 */
function signTestInternalToken(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(
    JSON.stringify({ iss: issuer, aud: 'core-finance-service', iat: now, exp: now + 90 }),
  );
  const signature = createHmac('sha256', INTERNAL_JWT_SECRET).update(`${header}.${body}`).digest('base64url');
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
  token: string;
};

/**
 * core-finance-service nao tem cadastro proprio: a identidade vem do auth-service
 * via JWT. Aqui forjamos um JWT valido (assinado com o JWT_SECRET do app) cujo
 * claim `sub` e o que os controllers leem (request.user.sub).
 */
export function makeUser(
  app: FastifyInstance,
  overrides: Partial<{ userId: string }> = {},
): FakeUser {
  const userId = overrides.userId ?? randomUUID();
  const token = (app as any).jwt.sign({ sub: userId });
  return { userId, token };
}

export type SeededCategories = {
  /** Categoria-pai de sistema "Alimentacao". */
  parentId: string;
  /** Subcategoria de sistema "Restaurantes" (filha de Alimentacao). */
  subId: string;
  /** Categoria-pai de sistema "Outros" (fallback). */
  outrosId: string;
  /** Subcategoria de sistema "Outros/Nao Classificado". */
  outrosSubId: string;
};

/**
 * Semeia a arvore minima de categorias de SISTEMA usada pelos fluxos de
 * transacao/orcamento. Categorias de sistema sao visiveis a todos os usuarios.
 */
export async function seedSystemCategories(prisma: PrismaClient): Promise<SeededCategories> {
  const parent = await prisma.category.create({
    data: { name: 'Alimentacao', isSystem: true, transactionType: 'expense', ruleType: 'ESSENTIAL' },
  });
  const sub = await prisma.category.create({
    data: { name: 'Restaurantes', isSystem: true, parentId: parent.id, transactionType: 'expense' },
  });

  const outros = await prisma.category.create({
    data: { name: 'Outros', isSystem: true, transactionType: 'expense' },
  });
  const outrosSub = await prisma.category.create({
    data: { name: 'Outros/Nao Classificado', isSystem: true, parentId: outros.id, transactionType: 'expense' },
  });

  return { parentId: parent.id, subId: sub.id, outrosId: outros.id, outrosSubId: outrosSub.id };
}
