import type { CurrentPlanInfo } from '../modules/auth/current-plan';
import { redis } from './redis';

const CACHE_TTL_SECONDS = 120;
// Ultimo plano que o billing confirmou. Vive bem mais que o cache curto e so serve de
// reserva quando o billing esta fora do ar (AUTH-03): quem paga nao pode virar FREE por
// causa de uma falha passageira.
const LAST_KNOWN_TTL_SECONDS = 86_400;

function cacheKey(userId: string): string {
  return `auth:plan:${userId}`;
}

function lastKnownKey(userId: string): string {
  return `auth:plan:last:${userId}`;
}

export async function getPlanFromCache(userId: string): Promise<CurrentPlanInfo | null> {
  const cached = await redis.get(cacheKey(userId));
  if (!cached) return null;
  return JSON.parse(cached) as CurrentPlanInfo;
}

export async function getLastKnownPlan(userId: string): Promise<CurrentPlanInfo | null> {
  const stored = await redis.get(lastKnownKey(userId));
  if (!stored) return null;
  return JSON.parse(stored) as CurrentPlanInfo;
}

/** Guarda o plano confirmado pelo billing: cache curto e ultimo plano conhecido. */
export async function setPlanInCache(userId: string, plan: CurrentPlanInfo): Promise<void> {
  const serialized = JSON.stringify(plan);
  await redis.set(cacheKey(userId), serialized, 'EX', CACHE_TTL_SECONDS);
  await redis.set(lastKnownKey(userId), serialized, 'EX', LAST_KNOWN_TTL_SECONDS);
}

/**
 * Apaga tudo o que o auth guarda do plano da pessoa no Redis (cache curto e ultimo plano
 * conhecido). Usado na exclusao da conta: a reserva de 24h nao pode sobreviver a ela (LGPD).
 */
export async function clearPlanCache(userId: string): Promise<void> {
  await redis.del(cacheKey(userId), lastKnownKey(userId));
}

/** Invalida so o cache curto; o ultimo plano conhecido segue como reserva ate o billing responder. */
export async function invalidatePlanCache(userId: string): Promise<void> {
  await redis.del(cacheKey(userId));
}
