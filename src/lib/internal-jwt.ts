import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../config/env';

const SERVICE_NAME = 'core-finance-service';
const TOKEN_TTL_SECONDS = 90;

export type InternalTokenPayload = { iss: string; aud: string; iat: number; exp: number };

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de curta duracao para autenticar chamadas service-to-service.
 * Substitui o antigo `SERVICE_TOKEN` estatico: o token carrega `iss` (identidade do
 * emissor), `aud` (destino pretendido) e expira em poucos segundos.
 */
export function signInternalToken(audience: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = base64url(
    JSON.stringify({ iss: SERVICE_NAME, aud: audience, iat: now, exp: now + TOKEN_TTL_SECONDS }),
  );
  const signature = createHmac('sha256', env.INTERNAL_JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');

  return `${header}.${body}.${signature}`;
}

/**
 * Verifica um JWT interno recebido de outro servico: assinatura, expiracao e que o
 * `aud` seja este servico. Retorna o payload (com `iss` do chamador) ou `null`.
 */
export function verifyInternalToken(token: string): InternalTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, signature] = parts;
  const expected = createHmac('sha256', env.INTERNAL_JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');

  const provided = Buffer.from(signature);
  const computed = Buffer.from(expected);
  if (provided.length !== computed.length || !timingSafeEqual(provided, computed)) {
    return null;
  }

  let payload: InternalTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (payload.aud !== SERVICE_NAME) return null;

  return payload;
}
