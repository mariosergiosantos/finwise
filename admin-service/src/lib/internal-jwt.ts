import { createPrivateKey, sign } from 'node:crypto';
import { env } from '../config/env';

export const INTERNAL_SERVICE_NAME = 'admin-service';
const TOKEN_TTL_SECONDS = 90;

function base64url(input: string): string {
  return Buffer.from(input).toString('base64url');
}

const privateKey = createPrivateKey({ key: JSON.parse(env.INTERNAL_JWT_PRIVATE_KEY), format: 'jwk' });

/**
 * Assina um JWT interno de curta duracao para autenticar chamadas service-to-service.
 * Achado I5 (pentest 2026-09-26): assina com a chave privada Ed25519 deste servico —
 * nao mais um HMAC com segredo compartilhado pelos 7 servicos.
 *
 * `admin-service` nunca recebe chamadas internas de outros servicos (so chama), entao
 * este modulo so precisa da funcao de assinar — sem `verifyInternalToken`.
 */
export function signInternalToken(audience: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(
    JSON.stringify({ iss: INTERNAL_SERVICE_NAME, aud: audience, iat: now, exp: now + TOKEN_TTL_SECONDS }),
  );
  const signature = sign(null, Buffer.from(`${header}.${body}`), privateKey).toString('base64url');

  return `${header}.${body}.${signature}`;
}

/**
 * Assina (Ed25519, assinatura destacada) uma mensagem publicada em um Redis Stream.
 * Mensagem em fila nao pode usar o JWT de 90s acima — ela pode ser consumida bem depois
 * de publicada —, entao o proprio conteudo e assinado e o consumidor confere contra a
 * chave publica deste servico.
 */
export function signInternalMessage(message: string): string {
  return sign(null, Buffer.from(message), privateKey).toString('base64url');
}
