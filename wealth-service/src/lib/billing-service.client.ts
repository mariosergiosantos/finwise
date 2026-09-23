import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';

export interface FamilyMembershipSnapshot {
  userId: string;
  familyGroupId: string | null;
  memberIds: string[];
}

/**
 * Sem cache local de proposito: este servico nao consome `billing.plan_updated`, entao
 * qualquer cache aqui manteria acesso de quem acabou de sair do grupo. So e chamado em
 * requisicoes com escopo diferente de `self`, e a composicao vem direto do banco do billing.
 */
export class BillingServiceClient {
  async getFamilyMembership(userId: string): Promise<FamilyMembershipSnapshot> {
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

    return response.json() as Promise<FamilyMembershipSnapshot>;
  }
}

export const billingServiceClient = new BillingServiceClient();
