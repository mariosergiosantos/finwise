import { randomUUID } from 'node:crypto';
import { redis } from '../../lib/redis';

/**
 * Controles de custo do chat. Os dois dependem do Redis e falham fechado: se ele cair a
 * pergunta e recusada (503 no controller), em vez de liberar gasto de IA sem limite.
 */

const DAY_SECONDS = 24 * 60 * 60;
const LOCK_TTL_SECONDS = 100;

const dayKey = (now: Date): string => now.toISOString().slice(0, 10);
const secondsUntilNextUtcDay = (now: Date): number =>
  Math.max(1, Math.ceil((Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()) / 1000));

export interface QuotaReservation {
  allowed: boolean;
  /** Pedido de reserva ja contabilizado; devolva com `refundQuota` se a pergunta nao for atendida. */
  key: string;
  retryAfterSeconds: number;
}

/** Reserva uma pergunta da cota diaria do usuario (dia UTC). */
export async function reserveDailyQuota(userId: string, limit: number, now: Date = new Date()): Promise<QuotaReservation> {
  const key = `ai-chat:daily:${userId}:${dayKey(now)}`;
  const used = await redis.incr(key);

  if (used === 1) {
    await redis.expire(key, 2 * DAY_SECONDS);
  }

  if (used > limit) {
    await redis.decr(key);
    return { allowed: false, key, retryAfterSeconds: secondsUntilNextUtcDay(now) };
  }

  return { allowed: true, key, retryAfterSeconds: 0 };
}

/** Pergunta que falhou por culpa do servico nao consome a cota do usuario. */
export async function refundQuota(reservation: QuotaReservation): Promise<void> {
  if (reservation.allowed) {
    await redis.decr(reservation.key);
  }
}

/** Uma pergunta por vez por usuario: impede disparar varias chamadas de IA em paralelo. */
export async function acquireTurnLock(userId: string): Promise<string | null> {
  const token = randomUUID();
  const result = await redis.set(`ai-chat:lock:${userId}`, token, 'EX', LOCK_TTL_SECONDS, 'NX');
  return result === 'OK' ? token : null;
}

export async function releaseTurnLock(userId: string, token: string): Promise<void> {
  const key = `ai-chat:lock:${userId}`;
  // So solta a propria trava: se ela expirou e outro turno a pegou, nao a derruba.
  if ((await redis.get(key)) === token) {
    await redis.del(key);
  }
}
