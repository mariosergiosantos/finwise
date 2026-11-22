import { redis } from './redis';

/**
 * Janela de corrida da rotacao do refresh token (AUTH-05, revisao de seguranca).
 *
 * Quem vence a rotacao reserva `rt_grace:{hashDoAntigo}` com o sucessor em claro
 * (NX, TTL da janela). Quem reapresenta o mesmo cookie dentro da janela recebe
 * EXATAMENTE esse sucessor, sem criar outro token. Sem a chave (expirou ou o
 * Redis falhou), o servico trata como reuso: fail-closed.
 *
 * 3 s bastam: na mesma aba o `tryRefresh` do hub ja divide uma unica promise;
 * a janela cobre so abas diferentes com o mesmo cookie.
 */
export const REFRESH_GRACE_SECONDS = 3;

export type GraceReservation = 'reserved' | 'taken' | 'unavailable';

export function refreshGraceKey(oldTokenHash: string): string {
  return `rt_grace:${oldTokenHash}`;
}

export async function reserveRefreshGrace(oldTokenHash: string, successorToken: string): Promise<GraceReservation> {
  try {
    const result = await redis.set(refreshGraceKey(oldTokenHash), successorToken, 'EX', REFRESH_GRACE_SECONDS, 'NX');
    return result === 'OK' ? 'reserved' : 'taken';
  } catch {
    return 'unavailable';
  }
}

/** Sucessor reservado na janela, ou null (inclusive com o Redis fora). */
export async function readRefreshGrace(oldTokenHash: string): Promise<string | null> {
  try {
    return await redis.get(refreshGraceKey(oldTokenHash));
  } catch {
    return null;
  }
}

/** Solta a reserva de uma rotacao que nao aconteceu. Nunca lanca. */
export async function releaseRefreshGrace(oldTokenHash: string): Promise<void> {
  try {
    await redis.del(refreshGraceKey(oldTokenHash));
  } catch {
    // A chave expira sozinha em REFRESH_GRACE_SECONDS.
  }
}
