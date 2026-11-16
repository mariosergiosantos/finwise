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
  const body = base64url(
    JSON.stringify({ iss: issuer, aud: 'core-finance-service', iat: now, exp: now + 90 }),
  );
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

/**
 * Toda conta precisa de uma instituicao: cria uma para o usuario (pela API, como o app faz) e devolve o id.
 */
export async function createInstitution(app: FastifyInstance, token: string, name = 'Banco Teste'): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/institutions',
    headers: authHeader(token),
    payload: { name, sigla: 'BT', color: '#6366f1' },
  });
  if (res.statusCode !== 201) throw new Error(`falha ao criar instituicao de teste: ${res.statusCode} ${res.body}`);
  return res.json().id as string;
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
