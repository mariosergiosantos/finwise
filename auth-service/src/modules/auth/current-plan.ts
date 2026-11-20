import { getBillingSnapshot } from '../../lib/billing-service.client';
import { getPlanFromCache, setPlanInCache } from '../../lib/plan-cache';
import { getPlanName, type PlanFeatureInfo, type PlanType, type SubscriptionStatus } from './plan.types';

export type CurrentPlanInfo = {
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
  /** Fim do período já pago. Opcional: um plano em cache de antes desta versão não o tem. */
  currentPeriodEnd?: string | null;
  /** Cancelamento agendado: o acesso segue até `currentPeriodEnd` e a assinatura não renova. */
  cancelAtPeriodEnd?: boolean;
};

function getDaysLeftInTrial(trialEndsAt: Date | null): number | null {
  if (!trialEndsAt) {
    return null;
  }

  return Math.max(0, Math.ceil((trialEndsAt.getTime() - Date.now()) / 86_400_000));
}

function buildFreeFallback(overrides?: Partial<CurrentPlanInfo>): CurrentPlanInfo {
  return {
    planType: 'FREE',
    effectivePlanType: 'FREE',
    planName: getPlanName('FREE'),
    status: 'ACTIVE',
    features: [
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ],
    hadTrial: false,
    trialEndsAt: null,
    daysLeftInTrial: null,
    isFamilyMember: false,
    familyGroupId: null,
    isFamilyOwner: false,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
    ...overrides,
  };
}

async function fetchCurrentPlanFromDb(userId: string): Promise<CurrentPlanInfo> {
  try {
    const snapshot = await getBillingSnapshot(userId);
    return {
      ...snapshot,
      daysLeftInTrial:
        snapshot.status === 'TRIAL' && snapshot.trialEndsAt
          ? getDaysLeftInTrial(new Date(snapshot.trialEndsAt))
          : snapshot.daysLeftInTrial,
    };
  } catch (err) {
    console.warn(
      '[getCurrentPlanInfo] Billing lookup failed, falling back to FREE plan:',
      err instanceof Error ? err.message : String(err),
    );
    return buildFreeFallback();
  }
}

export async function getCurrentPlanInfo(userId: string): Promise<CurrentPlanInfo> {
  try {
    const cached = await getPlanFromCache(userId);
    if (cached) return cached;
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache read failed, fetching from DB:', err instanceof Error ? err.message : String(err));
  }

  const plan = await fetchCurrentPlanFromDb(userId);

  try {
    await setPlanInCache(userId, plan);
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache write failed, returning plan anyway:', err instanceof Error ? err.message : String(err));
  }

  return plan;
}
