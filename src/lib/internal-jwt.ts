import { createHmac } from 'node:crypto';
import { env } from '../config/env';

const SERVICE_NAME = 'admin-service';
const TOKEN_TTL_SECONDS = 90;

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

/**
 * Assina um JWT interno de curta duracao para autenticar chamadas service-to-service.
 * Substitui o antigo `SERVICE_TOKEN` estatico: o token carrega `iss` (identidade do
 * emissor), `aud` (destino pretendido) e expira em poucos segundos.
 *
 * `admin-service` nunca recebe chamadas internas de outros servicos (so chama), entao
 * este modulo so precisa da funcao de assinar — sem `verifyInternalToken`.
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
