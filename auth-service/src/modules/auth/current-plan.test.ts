jest.mock('../../lib/billing-service.client', () => ({
  getBillingSnapshot: jest.fn(),
}));

jest.mock('../../lib/plan-cache', () => ({
  getPlanFromCache: jest.fn().mockResolvedValue(null),
  setPlanInCache: jest.fn().mockResolvedValue(undefined),
  invalidatePlanCache: jest.fn().mockResolvedValue(undefined),
}));

import { getBillingSnapshot } from '../../lib/billing-service.client';
import { getCurrentPlanInfo } from './current-plan';

describe('getCurrentPlanInfo', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns FREE fallback when the billing-service lookup fails', async () => {
    (getBillingSnapshot as jest.Mock).mockRejectedValue(new Error('billing unavailable'));

    const result = await getCurrentPlanInfo('user-1');

    expect(result.planType).toBe('FREE');
    expect(result.features).toEqual([
      { featureKey: 'transactions_per_month', limit: 50 },
      { featureKey: 'budgets_active', limit: 3 },
    ]);
  });

  it('leva o cancelamento agendado e o fim do período até o /auth/me', async () => {
    (getBillingSnapshot as jest.Mock).mockResolvedValue({
      planType: 'PRO',
      effectivePlanType: 'PRO',
      planName: 'Pro',
      status: 'ACTIVE',
      features: [],
      hadTrial: true,
      trialEndsAt: '2026-10-01T00:00:00.000Z',
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: '2026-12-20T00:00:00.000Z',
      cancelAtPeriodEnd: true,
    });

    const result = await getCurrentPlanInfo('user-1');

    expect(result.cancelAtPeriodEnd).toBe(true);
    expect(result.currentPeriodEnd).toBe('2026-12-20T00:00:00.000Z');
    expect(result.hadTrial).toBe(true);
    expect(result.trialEndsAt).toBe('2026-10-01T00:00:00.000Z');
  });

  it('o fallback FREE (billing fora do ar) não inventa cancelamento nem fim de período', async () => {
    (getBillingSnapshot as jest.Mock).mockRejectedValue(new Error('billing fora do ar'));

    const result = await getCurrentPlanInfo('user-2');

    expect(result.cancelAtPeriodEnd).toBe(false);
    expect(result.currentPeriodEnd).toBeNull();
  });

  it('maps the billing-service snapshot into the current plan payload', async () => {
    (getBillingSnapshot as jest.Mock).mockResolvedValue({
      planType: 'PRO',
      effectivePlanType: 'FAMILY',
      planName: 'Familia',
      status: 'ACTIVE',
      features: [{ featureKey: 'advanced_analytics', limit: null }],
      hadTrial: false,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    });

    const result = await getCurrentPlanInfo('user-1');

    expect(result.planType).toBe('PRO');
    expect(result.effectivePlanType).toBe('FAMILY');
    expect(result.features).toEqual([{ featureKey: 'advanced_analytics', limit: null }]);
  });

  it('recomputes trial days when the billing-service returns trialEndsAt', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    (getBillingSnapshot as jest.Mock).mockResolvedValue({
      planType: 'PRO',
      effectivePlanType: 'PRO',
      planName: 'Pro',
      status: 'TRIAL',
      features: [],
      hadTrial: true,
      trialEndsAt: tomorrow,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
    });

    const result = await getCurrentPlanInfo('user-1');

    expect(result.status).toBe('TRIAL');
    expect(result.daysLeftInTrial).toBeGreaterThanOrEqual(1);
  });
});
