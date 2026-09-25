import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

export interface FamilyMembershipSnapshot {
  userId: string;
  familyGroupId: string | null;
  memberIds: string[];
}

export interface SubscriptionFeatureInfo {
  featureKey: string;
  limit: number | null;
}

export interface SubscriptionSnapshot {
  userId: string;
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: 'ACTIVE' | 'TRIAL' | 'PAST_DUE' | 'CANCELED' | 'INCOMPLETE';
  features: SubscriptionFeatureInfo[];
  generatedAt: string;
}

/**
 * Sem cache local de proposito: este servico nao tem Redis e nao consome
 * `billing.plan_updated`, entao qualquer cache aqui manteria acesso de quem acabou de
 * sair do grupo ou de fazer downgrade. A composicao familiar so e consultada em
 * requisicoes com escopo diferente de `self`; as features sao consultadas a cada
 * requisicao pelo gate de patrimonio (`checkFeature`), e em troca o upgrade vale na hora.
 */
export class BillingServiceClient {
  async getSubscriptionInfo(userId: string): Promise<SubscriptionSnapshot> {
    const response = await this.get(`/internal/subscriptions/${userId}/features`);

    if (!response.ok) {
      throw new Error(`Billing service feature lookup failed with status ${response.status}`);
    }

    return response.json() as Promise<SubscriptionSnapshot>;
  }

  async hasFeatureAccess(userId: string, featureKey: string): Promise<boolean> {
    const info = await this.getSubscriptionInfo(userId);
    return info.features.some((feature) => feature.featureKey === featureKey);
  }

  async getFamilyMembership(userId: string): Promise<FamilyMembershipSnapshot> {
    const response = await this.get(`/internal/subscriptions/${userId}/family`);

    if (!response.ok) {
      throw new Error(`Billing service family lookup failed with status ${response.status}`);
    }

    return response.json() as Promise<FamilyMembershipSnapshot>;
  }

  private get(path: string): Promise<Response> {
    return fetch(new URL(path, env.BILLING_SERVICE_URL), {
      headers: {
        'x-service-token': signInternalToken('billing-service'),
        'x-correlation-id': getLogContext().correlationId,
      },
      signal: AbortSignal.timeout(5000),
    });
  }
}

export const billingServiceClient = new BillingServiceClient();
