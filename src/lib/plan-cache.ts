import type { CurrentPlanInfo } from '../modules/auth/current-plan';
import { redis } from './redis';

const CACHE_TTL_SECONDS = 120;

function cacheKey(userId: string): string {
  return `auth:plan:${userId}`;
}

export async function getPlanFromCache(userId: string): Promise<CurrentPlanInfo | null> {
  const cached = await redis.get(cacheKey(userId));
  if (!cached) return null;
  return JSON.parse(cached) as CurrentPlanInfo;
}

export async function setPlanInCache(userId: string, plan: CurrentPlanInfo): Promise<void> {
  await redis.set(cacheKey(userId), JSON.stringify(plan), 'EX', CACHE_TTL_SECONDS);
}

export async function invalidatePlanCache(userId: string): Promise<void> {
  await redis.del(cacheKey(userId));
}
