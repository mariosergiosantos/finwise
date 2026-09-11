jest.mock('./redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

import { redis } from './redis';
import { getPlanFromCache, setPlanInCache, invalidatePlanCache } from './plan-cache';
import type { CurrentPlanInfo } from '../modules/auth/current-plan';

const freePlan: CurrentPlanInfo = {
  planType: 'FREE' as any,
  effectivePlanType: 'FREE' as any,
  planName: 'Gratuito',
  status: 'ACTIVE' as any,
  features: [{ featureKey: 'transactions_per_month', limit: 50 }],
  hadTrial: false,
  trialEndsAt: null,
  daysLeftInTrial: null,
  isFamilyMember: false,
  familyGroupId: null,
  isFamilyOwner: false,
};

describe('plan-cache', () => {
  beforeEach(() => jest.resetAllMocks());

  describe('getPlanFromCache', () => {
    it('retorna null quando não há entrada no cache', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);

      const result = await getPlanFromCache('user-1');

      expect(result).toBeNull();
      expect(redis.get).toHaveBeenCalledWith('auth:plan:user-1');
    });

    it('retorna objeto parseado quando há entrada no cache', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(freePlan));

      const result = await getPlanFromCache('user-1');

      expect(result).toEqual(freePlan);
    });
  });

  describe('setPlanInCache', () => {
    it('armazena o plano serializado com TTL de 120 segundos', async () => {
      (redis.set as jest.Mock).mockResolvedValue('OK');

      await setPlanInCache('user-1', freePlan);

      expect(redis.set).toHaveBeenCalledWith(
        'auth:plan:user-1',
        JSON.stringify(freePlan),
        'EX',
        120,
      );
    });
  });

  describe('invalidatePlanCache', () => {
    it('deleta a chave do cache', async () => {
      (redis.del as jest.Mock).mockResolvedValue(1);

      await invalidatePlanCache('user-1');

      expect(redis.del).toHaveBeenCalledWith('auth:plan:user-1');
    });
  });
});
