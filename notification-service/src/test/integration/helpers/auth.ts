import { createPrivateKey, sign } from 'node:crypto';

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
 * este servico. Espelha `src/lib/internal-jwt.ts` (achado I5: Ed25519, nao mais HMAC).
 */
function signTestInternalToken(issuer: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'EdDSA', typ: 'JWT' }));
  const body = base64url(
    JSON.stringify({ iss: issuer, aud: 'notification-service', iat: now, exp: now + 90 }),
  );
  const signature = sign(null, Buffer.from(`${header}.${body}`), testPrivateKey).toString('base64url');
  return `${header}.${body}.${signature}`;
}

/**
 * Header `x-service-token` com um JWT interno valido, assinado como `issuer`
 * (ex.: `'core-finance-service'`) — substitui o antigo token estatico compartilhado.
 */
export function internalServiceHeader(issuer: string): { 'x-service-token': string } {
  return { 'x-service-token': signTestInternalToken(issuer) };
}
