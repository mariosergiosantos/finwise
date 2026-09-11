import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

export const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';

const INTERNAL_JWT_SECRET = process.env.INTERNAL_JWT_SECRET ?? 'integration-internal-jwt-secret-0123456789ab';

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de teste, simulando um servico emissor arbitrario chamando
 * este servico. Espelha `src/lib/internal-jwt.ts`.
 */
function signTestInternalToken(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(JSON.stringify({ iss: issuer, aud: 'ai-service', iat: now, exp: now + 90 }));
  const signature = createHmac('sha256', INTERNAL_JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Header `x-service-token` com um JWT interno valido, assinado como `issuer`
 * (ex.: `'core-finance-service'`) — substitui o antigo token estatico compartilhado.
 */
export function internalServiceHeader(issuer: string = 'core-finance-service'): { 'x-service-token': string } {
  return { 'x-service-token': signTestInternalToken(issuer) };
}

export function bearerHeader(app: FastifyInstance, userId: string = TEST_USER_ID): { authorization: string } {
  const token = (app as unknown as { jwt: { sign: (p: object) => string } }).jwt.sign({ sub: userId });
  return { authorization: `Bearer ${token}` };
}

export const sampleCategories = [
  { id: 'cat-alimentacao', name: 'Alimentação', parent_id: null },
  { id: 'sub-restaurantes', name: 'Restaurantes', parent_id: 'cat-alimentacao' },
  { id: 'cat-outros', name: 'Outros', parent_id: null },
  { id: 'sub-outros-nc', name: 'Outros/Não Classificado', parent_id: 'cat-outros' },
];
