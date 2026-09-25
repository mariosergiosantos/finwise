import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { redis } from './redis';
import { signInternalToken } from './internal-jwt';

export interface SubscriptionFeatureInfo {
  featureKey: string;
  limit: number | null;
}

/** Espelha o enum SubscriptionStatus do billing-service. PAST_DUE é carência: mantém as features. */
export type SubscriptionStatus = 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE';

export interface SubscriptionSnapshot {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: SubscriptionStatus;
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
}

export interface FamilyMembershipSnapshot {
  userId: string;
  familyGroupId: string | null;
  memberIds: string[];
}

const CACHE_TTL_SECONDS = 300;

function cacheKey(userId: string): string {
  return `billing:subscription:${userId}`;
}

function familyCacheKey(userId: string): string {
  return `billing:family:${userId}`;
}

export class BillingFeatureGateClient {
  async getSubscriptionInfo(userId: string): Promise<SubscriptionSnapshot> {
    const key = cacheKey(userId);
    const cached = await redis.get(key);

    if (cached) {
      return JSON.parse(cached) as SubscriptionSnapshot;
    }

    const url = new URL(`/internal/subscriptions/${userId}/features`, env.BILLING_SERVICE_URL);

    const response = await fetch(url, {
      headers: {
        'x-service-token': signInternalToken('billing-service'),
        'x-correlation-id': getLogContext().correlationId,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Billing service feature lookup failed with status ${response.status}`);
    }

    const payload = await response.json() as SubscriptionSnapshot;
    await redis.set(key, JSON.stringify(payload), 'EX', CACHE_TTL_SECONDS);
    return payload;
  }

  async hasFeatureAccess(userId: string, featureKey: string): Promise<boolean> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.some((feature) => feature.featureKey === featureKey);
  }

  async getFeatureLimit(userId: string, featureKey: string): Promise<number | null | undefined> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.find((feature) => feature.featureKey === featureKey)?.limit;
  }

  /**
   * Integrantes ativos do grupo familiar do usuario (inclui o proprio usuario). O billing
   * republica `billing.plan_updated` para todo o grupo a cada mudanca de membership, e o
   * worker chama `invalidateCache`, que limpa esta chave junto com a de features.
   */
  async getFamilyMembership(userId: string): Promise<FamilyMembershipSnapshot> {
    const key = familyCacheKey(userId);
    const cached = await redis.get(key);

    if (cached) {
      return JSON.parse(cached) as FamilyMembershipSnapshot;
    }

    const url = new URL(`/internal/subscriptions/${userId}/family`, env.BILLING_SERVICE_URL);

    const response = await fetch(url, {
      headers: {
        'x-service-token': signInternalToken('billing-service'),
        'x-correlation-id': getLogContext().correlationId,
      },
      signal: AbortSignal.timeout(5000),
    });

    if (!response.ok) {
      throw new Error(`Billing service family lookup failed with status ${response.status}`);
    }

    const payload = await response.json() as FamilyMembershipSnapshot;
    await redis.set(key, JSON.stringify(payload), 'EX', CACHE_TTL_SECONDS);
    return payload;
  }

  async invalidateCache(userId: string): Promise<void> {
    await redis.del(cacheKey(userId), familyCacheKey(userId));
  }
}

export const billingFeatureGateClient = new BillingFeatureGateClient();
