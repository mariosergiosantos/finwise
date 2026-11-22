const getPlanFromCache = jest.fn();
const setPlanInCache = jest.fn();

jest.mock('../../lib/billing-service.client', () => ({ getBillingSnapshot: jest.fn() }));
jest.mock('../../lib/plan-cache', () => ({
  getPlanFromCache: (...a: unknown[]) => getPlanFromCache(...a),
  setPlanInCache: (...a: unknown[]) => setPlanInCache(...a),
  getLastKnownPlan: jest.fn().mockResolvedValue(null),
  invalidatePlanCache: jest.fn(),
}));

import { getBillingSnapshot } from '../../lib/billing-service.client';
import { getCurrentPlanInfo } from './current-plan';

beforeEach(() => {
  jest.clearAllMocks();
  getPlanFromCache.mockResolvedValue(null);
  setPlanInCache.mockResolvedValue(undefined);
});

describe('getCurrentPlanInfo - cache', () => {
  it('retorna o plano do cache quando disponível, sem consultar o billing', async () => {
    getPlanFromCache.mockResolvedValue({ planType: 'PRO', effectivePlanType: 'PRO' });
    const result = await getCurrentPlanInfo('user-1');
    expect(result).toMatchObject({ planType: 'PRO' });
    expect(getBillingSnapshot).not.toHaveBeenCalled();
  });

  it('busca no DB quando a leitura de cache falha', async () => {
    getPlanFromCache.mockRejectedValue(new Error('redis down'));
    (getBillingSnapshot as jest.Mock).mockResolvedValue({
      planType: 'PRO', effectivePlanType: 'PRO', status: 'ACTIVE', features: [],
      hadTrial: false, trialEndsAt: null, daysLeftInTrial: null,
      isFamilyMember: false, familyGroupId: null, isFamilyOwner: false,
    });
    const result = await getCurrentPlanInfo('user-1');
    expect(result.planType).toBe('PRO');
    expect(getBillingSnapshot).toHaveBeenCalled();
  });

  it('retorna o plano mesmo quando a escrita no cache falha', async () => {
    (getBillingSnapshot as jest.Mock).mockResolvedValue({
      planType: 'FREE', effectivePlanType: 'FREE', status: 'ACTIVE', features: [],
      hadTrial: false, trialEndsAt: null, daysLeftInTrial: 5,
      isFamilyMember: false, familyGroupId: null, isFamilyOwner: false,
    });
    setPlanInCache.mockRejectedValue(new Error('write fail'));
    const result = await getCurrentPlanInfo('user-1');
    expect(result.planType).toBe('FREE');
    expect(result.daysLeftInTrial).toBe(5);
  });
});
