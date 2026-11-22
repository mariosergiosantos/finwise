import { getBillingSnapshot } from '../../lib/billing-service.client';
import { getLastKnownPlan, getPlanFromCache, setPlanInCache } from '../../lib/plan-cache';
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
  /**
   * `true` quando o billing nao respondeu e o plano e o ultimo conhecido (ou o FREE padrao,
   * se nunca houve um). Ausente quando o plano veio do billing ou do cache dele.
   */
  unavailable?: boolean;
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

async function fetchPlanFromBilling(userId: string): Promise<CurrentPlanInfo> {
  const snapshot = await getBillingSnapshot(userId);
  return {
    ...snapshot,
    daysLeftInTrial:
      snapshot.status === 'TRIAL' && snapshot.trialEndsAt
        ? getDaysLeftInTrial(new Date(snapshot.trialEndsAt))
        : snapshot.daysLeftInTrial,
  };
}

/**
 * Plano a usar quando o billing nao responde (AUTH-03): o ultimo plano que ele confirmou,
 * para nao rebaixar quem paga; so sem esse registro cai no FREE. Em ambos os casos o plano
 * vai marcado como `unavailable` e nunca entra no cache, senao o plano de reserva
 * continuaria valendo depois que o billing voltasse.
 */
async function planWhileBillingIsDown(userId: string): Promise<CurrentPlanInfo> {
  try {
    const lastKnown = await getLastKnownPlan(userId);
    if (lastKnown) return { ...lastKnown, unavailable: true };
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Last known plan read failed:', err instanceof Error ? err.message : String(err));
  }
  return buildFreeFallback({ unavailable: true });
}

export async function getCurrentPlanInfo(userId: string): Promise<CurrentPlanInfo> {
  try {
    const cached = await getPlanFromCache(userId);
    if (cached) return cached;
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache read failed, fetching from DB:', err instanceof Error ? err.message : String(err));
  }

  let plan: CurrentPlanInfo;
  try {
    plan = await fetchPlanFromBilling(userId);
  } catch (err) {
    console.warn(
      '[getCurrentPlanInfo] Billing lookup failed, using the last known plan:',
      err instanceof Error ? err.message : String(err),
    );
    return planWhileBillingIsDown(userId);
  }

  try {
    await setPlanInCache(userId, plan);
  } catch (err) {
    console.warn('[getCurrentPlanInfo] Cache write failed, returning plan anyway:', err instanceof Error ? err.message : String(err));
  }

  return plan;
}
