import { createHmac } from 'node:crypto';
import { env } from '../config/env';

const SERVICE_NAME = 'wealth-service';
const TOKEN_TTL_SECONDS = 90;

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de curta duracao (HS256, `iss`/`aud`/`exp`) para autenticar
 * chamadas service-to-service — mesmo formato verificado por `verifyServiceToken`
 * nos demais servicos.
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
