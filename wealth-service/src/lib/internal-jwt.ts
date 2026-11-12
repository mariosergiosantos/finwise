import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import { env } from '../config/env';

const SERVICE_NAME = 'wealth-service';
const TOKEN_TTL_SECONDS = 90;

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

const privateKey = createPrivateKey({ key: JSON.parse(env.INTERNAL_JWT_PRIVATE_KEY), format: 'jwk' });

const trustedPublicKeys: Record<string, KeyObject> = Object.fromEntries(
  Object.entries(JSON.parse(env.INTERNAL_JWT_PUBLIC_KEYS) as Record<string, object>).map(([issuer, jwk]) => [
    issuer,
    createPublicKey({ key: jwk, format: 'jwk' }),
  ]),
);

export type InternalTokenPayload = { iss: string; aud: string; iat: number; exp: number };

/**
 * Verifica um JWT interno recebido de outro servico: assinatura pela chave publica do `iss`
 * reivindicado, `exp` valido e `aud` sendo este servico. Mesma regra dos demais servicos.
 */
export function verifyInternalToken(token: string): InternalTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [header, body, signature] = parts;

  let payload: InternalTokenPayload;
  try {
    payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  } catch {
    return null;
  }

  const issuerKey = typeof payload.iss === 'string' ? trustedPublicKeys[payload.iss] : undefined;
  if (!issuerKey) return null;

  const signatureValid = verify(null, Buffer.from(`${header}.${body}`), issuerKey, Buffer.from(signature, 'base64url'));
  if (!signatureValid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (payload.aud !== SERVICE_NAME) return null;

  return payload;
}

/**
 * Assina um JWT interno de curta duracao (`iss`/`aud`/`exp`) para autenticar chamadas
 * service-to-service — mesmo formato verificado por `verifyServiceToken` nos demais
 * servicos. Achado I5 (pentest 2026-09-26): assina com a chave privada Ed25519 deste
 * servico — nao mais um HMAC com segredo compartilhado pelos 7 servicos.
 */
export function signInternalToken(audience: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(
    JSON.stringify({ iss: SERVICE_NAME, aud: audience, iat: now, exp: now + TOKEN_TTL_SECONDS }),
  );
  const signature = sign(null, Buffer.from(`${header}.${body}`), privateKey).toString('base64url');

  return `${header}.${body}.${signature}`;
}
