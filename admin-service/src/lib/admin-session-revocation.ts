import { env } from '../config/env';
import { redis } from './redis';

/**
 * Encerrar todas as sessoes de um admin (recuperacao de senha, senha redefinida
 * por outro admin, desativacao e mudanca de role).
 *
 * - Refresh tokens: cada `admin:refresh:{jti}` e indexado no set
 *   `admin:refresh:byAdmin:{adminId}` para poder ser apagado em lote.
 * - Access tokens (8h, nunca checados contra o banco): a marca
 *   `admin_revoked_before:{adminId}` guarda o epoch (s) da revogacao; o
 *   `verifyAdminJWT` rejeita tokens com `iat` anterior. A marca dura o TTL do
 *   refresh (ADMIN_REFRESH_TOKEN_TTL_DAYS), nao so as 8h do access: qualquer
 *   token assinado antes da revogacao segue recusado enquanto puder existir.
 *
 * A checagem do access token e fail-open (Redis fora nao derruba o portal),
 * mesmo trade-off documentado em login-lockout.ts.
 */
function revocationMarkTtlSeconds(): number {
  return env.ADMIN_REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60;
}

export function adminRefreshKey(jti: string): string {
  return `admin:refresh:${jti}`;
}

export function adminRefreshIndexKey(adminId: string): string {
  return `admin:refresh:byAdmin:${adminId}`;
}

export function adminRevokedBeforeKey(adminId: string): string {
  return `admin_revoked_before:${adminId}`;
}

function warn(message: string, error: unknown): void {
  if (env.NODE_ENV !== 'test') {
    console.error(`[admin-session-revocation] ${message}:`, error instanceof Error ? error.message : String(error));
  }
}

/** Indexa um refresh token recem-emitido. Nunca lanca. */
export async function trackAdminRefreshToken(adminId: string, jti: string, ttlSeconds: number): Promise<void> {
  try {
    await redis.sadd(adminRefreshIndexKey(adminId), jti);
    await redis.expire(adminRefreshIndexKey(adminId), ttlSeconds);
  } catch (error) {
    warn('Falha ao indexar refresh token do admin', error);
  }
}

/** Remove um refresh token do indice (rotacao ou logout). Nunca lanca. */
export async function untrackAdminRefreshToken(adminId: string, jti: string): Promise<void> {
  try {
    await redis.srem(adminRefreshIndexKey(adminId), jti);
  } catch (error) {
    warn('Falha ao remover refresh token do indice do admin', error);
  }
}

/** Revoga todos os refresh tokens e invalida os access tokens ja emitidos. */
export async function revokeAllAdminSessions(adminId: string): Promise<void> {
  const indexKey = adminRefreshIndexKey(adminId);
  const jtis = await redis.smembers(indexKey);
  const keys = [...jtis.map(adminRefreshKey), indexKey];
  await redis.del(...keys);
  await redis.set(
    adminRevokedBeforeKey(adminId),
    String(Math.floor(Date.now() / 1000)),
    'EX',
    revocationMarkTtlSeconds(),
  );
}

/** True quando o token foi emitido antes de uma revogacao. Fail-open. */
export async function isAdminTokenRevoked(adminId: string, issuedAt: number | undefined): Promise<boolean> {
  if (typeof issuedAt !== 'number') return false;
  try {
    const value = await redis.get(adminRevokedBeforeKey(adminId));
    return value !== null && issuedAt < Number(value);
  } catch (error) {
    warn('Falha ao consultar revogacao de sessao do admin (seguindo sem bloquear)', error);
    return false;
  }
}
