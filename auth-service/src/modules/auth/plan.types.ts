export const planTypes = ['FREE', 'PRO', 'FAMILY'] as const;
export type PlanType = (typeof planTypes)[number];

export const subscriptionStatuses = ['ACTIVE', 'TRIAL'] as const;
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
