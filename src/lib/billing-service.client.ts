import { env } from '../config/env';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';
import { getPlanName, type PlanFeatureInfo, type PlanType, type SubscriptionStatus } from '../modules/auth/plan.types';

type InternalSubscriptionSnapshot = {
  userId: string;
  planType: PlanType;
  effectivePlanType: PlanType;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  generatedAt: string;
};

export type BillingSnapshot = {
  planType: PlanType;
  effectivePlanType: PlanType;
  planName: string;
  status: SubscriptionStatus;
  features: PlanFeatureInfo[];
  hadTrial: boolean;
  trialEndsAt: string | null;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
  familyGroupId: string | null;
  isFamilyOwner: boolean;
};

export async function getBillingSnapshot(userId: string): Promise<BillingSnapshot> {
  const url = new URL(`/internal/subscriptions/${userId}/features`, env.BILLING_SERVICE_URL);

  const response = await fetch(url, {
    headers: {
      'x-service-token': signInternalToken('billing-service'),
      // Propaga o correlationId para correlacionar a jornada entre serviços.
      'x-correlation-id': getLogContext().correlationId,
    },
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(`Billing service lookup failed with status ${response.status}`);
  }

  const snapshot = await response.json() as InternalSubscriptionSnapshot;

  return {
    planType: snapshot.planType,
    effectivePlanType: snapshot.effectivePlanType,
    planName: getPlanName(snapshot.effectivePlanType),
    status: snapshot.status,
    features: snapshot.features,
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
  };
}
