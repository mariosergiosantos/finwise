export const planTypes = ['FREE', 'PRO', 'FAMILY'] as const;
export type PlanType = (typeof planTypes)[number];

// Espelha o enum SubscriptionStatus do billing-service. PAST_DUE é carência: mantém o plano.
export const subscriptionStatuses = ['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELED', 'INCOMPLETE'] as const;
export type SubscriptionStatus = (typeof subscriptionStatuses)[number];

export type PlanFeatureInfo = {
  featureKey: string;
  limit: number | null;
};

export function getPlanName(planType: PlanType): string {
  switch (planType) {
    case 'PRO':
      return 'Pro';
    case 'FAMILY':
      return 'Familia';
    case 'FREE':
    default:
      return 'Gratuito';
  }
}
