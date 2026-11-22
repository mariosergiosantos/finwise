jest.mock('./redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

import { redis } from './redis';
import { getPlanFromCache, getLastKnownPlan, setPlanInCache, invalidatePlanCache, clearPlanCache } from './plan-cache';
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

  describe('ultimo plano conhecido (AUTH-03)', () => {
    it('setPlanInCache tambem guarda o ultimo plano conhecido com TTL longo', async () => {
      (redis.set as jest.Mock).mockResolvedValue('OK');

      await setPlanInCache('user-1', freePlan);

      expect(redis.set).toHaveBeenCalledWith('auth:plan:last:user-1', JSON.stringify(freePlan), 'EX', 86_400);
    });

    it('getLastKnownPlan devolve null sem entrada e o plano parseado com entrada', async () => {
      (redis.get as jest.Mock).mockResolvedValueOnce(null);
      await expect(getLastKnownPlan('user-1')).resolves.toBeNull();
      expect(redis.get).toHaveBeenCalledWith('auth:plan:last:user-1');

      (redis.get as jest.Mock).mockResolvedValueOnce(JSON.stringify(freePlan));
      await expect(getLastKnownPlan('user-1')).resolves.toEqual(freePlan);
    });

    it('invalidar o cache curto preserva o ultimo plano conhecido', async () => {
      (redis.del as jest.Mock).mockResolvedValue(1);

      await invalidatePlanCache('user-1');

      expect(redis.del).toHaveBeenCalledTimes(1);
      expect(redis.del).not.toHaveBeenCalledWith('auth:plan:last:user-1');
    });
  });

  describe('clearPlanCache (exclusao da conta, LGPD)', () => {
    it('remove o cache curto E o ultimo plano conhecido', async () => {
      (redis.del as jest.Mock).mockResolvedValue(2);

      await clearPlanCache('user-1');

      expect(redis.del).toHaveBeenCalledWith('auth:plan:user-1', 'auth:plan:last:user-1');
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
