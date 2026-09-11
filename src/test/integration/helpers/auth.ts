import { createHmac } from 'node:crypto';
import type { FastifyInstance } from 'fastify';

let counter = 0;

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
  const body = base64url(JSON.stringify({ iss: issuer, aud: 'auth-service', iat: now, exp: now + 90 }));
  const signature = createHmac('sha256', INTERNAL_JWT_SECRET).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Header `x-service-token` com um JWT interno valido, assinado como `issuer`
 * (ex.: `'billing-service'`) — substitui o antigo token estatico compartilhado.
 */
export function internalServiceHeader(issuer: string = 'core-finance-service'): { 'x-service-token': string } {
  return { 'x-service-token': signTestInternalToken(issuer) };
}

export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}+${Date.now()}-${counter}@integration.test`;
}

export type RegisteredUser = {
  userId: string;
  email: string;
  password: string;
  token: string;
  refreshTokenCookie: string; // valor bruto do cookie para uso em headers Cookie
};

export async function registerUser(
  app: FastifyInstance,
  overrides: Partial<{ email: string; password: string }> = {},
): Promise<RegisteredUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? 'senha-integração-123';

  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email,
      password,
      currency: 'BRL',
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: 'v1',
    },
  });

  if (response.statusCode !== 201) {
    throw new Error(`registerUser falhou: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { userId: string; token: string };
  const setCookieHeader = response.headers['set-cookie'];
  const cookieStr = Array.isArray(setCookieHeader) ? setCookieHeader[0] : (setCookieHeader ?? '');
  const match = cookieStr.match(/refresh_token=([^;]+)/);
  const refreshTokenCookie = match?.[1] ?? '';

  return { userId: body.userId, email, password, token: body.token, refreshTokenCookie };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
