import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto';
import { env } from '../config/env';

const SERVICE_NAME = 'notification-service';
const TOKEN_TTL_SECONDS = 90;

export type InternalTokenPayload = { iss: string; aud: string; iat: number; exp: number };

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

/**
 * Assina um JWT interno de curta duracao para autenticar chamadas service-to-service.
 * Achado I5 (pentest 2026-09-26): assina com a chave privada Ed25519 deste servico —
 * nao mais um HMAC com segredo compartilhado pelos 7 servicos (ver
 * `verifyInternalToken` abaixo para o porque isso fecha o achado).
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

/**
 * Verifica um JWT interno recebido de outro servico: a assinatura precisa bater com a
 * chave publica do `iss` reivindicado no payload, alem de `exp` valido e `aud` sendo
 * este servico. Achado I5: como cada servico tem seu proprio par de chaves, forjar um
 * `iss` exige a chave privada daquele servico especifico — nao basta mais conhecer um
 * segredo compartilhado por todos.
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

  let signatureValid: boolean;
  try {
    signatureValid = verify(null, Buffer.from(`${header}.${body}`), issuerKey, Buffer.from(signature, 'base64url'));
  } catch {
    return null;
  }
  if (!signatureValid) return null;

  const now = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== 'number' || payload.exp < now) return null;
  if (payload.aud !== SERVICE_NAME) return null;

  return payload;
}

/**
 * Verifica a assinatura Ed25519 destacada de uma mensagem publicada por outro servico
 * em um Redis Stream. Mensagem em fila nao pode usar o JWT de 90s acima (ela pode ser
 * consumida bem depois de publicada), entao o emissor assina o proprio conteudo. Mesma
 * garantia do achado I5: forjar um `issuer` exige a chave privada daquele servico —
 * acesso de escrita ao Redis, sozinho, nao basta.
 */
export function verifyInternalMessage(issuer: string, message: string, signature: string): boolean {
  const issuerKey = trustedPublicKeys[issuer];
  if (!issuerKey) return false;

  try {
    return verify(null, Buffer.from(message), issuerKey, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}
