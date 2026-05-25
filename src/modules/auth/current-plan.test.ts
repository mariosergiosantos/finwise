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
