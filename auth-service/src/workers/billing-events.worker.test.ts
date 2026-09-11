// O worker usa um client Redis dedicado (`new Redis(...)`, ver billing-events.worker.ts),
// não o singleton de '../lib/redis' — por isso mockamos o módulo 'ioredis' diretamente.
const mockRedis = {
  xgroup: jest.fn(),
  xreadgroup: jest.fn(),
  xack: jest.fn(),
};

jest.mock('ioredis', () => jest.fn().mockImplementation(() => mockRedis));

jest.mock('../lib/plan-cache', () => ({
  invalidatePlanCache: jest.fn(),
}));

import { invalidatePlanCache } from '../lib/plan-cache';
import { processBillingEvent } from './billing-events.worker';

const redis = mockRedis;

describe('processBillingEvent (auth-service)', () => {
  beforeEach(() => jest.resetAllMocks());

  it('invalida o cache do plano para userId válido', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (invalidatePlanCache as jest.Mock).mockResolvedValue(undefined);

    await processBillingEvent('msg-1', ['userId', 'user-abc', 'newPlanType', 'PRO']);

    expect(invalidatePlanCache).toHaveBeenCalledWith('user-abc');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-1');
  });

  it('faz xack mesmo quando invalidatePlanCache lança erro', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);
    (invalidatePlanCache as jest.Mock).mockRejectedValue(new Error('Redis error'));

    await processBillingEvent('msg-2', ['userId', 'user-xyz', 'newPlanType', 'FREE']);

    expect(invalidatePlanCache).toHaveBeenCalledWith('user-xyz');
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-2');
  });

  it('pula invalidação e faz xack quando userId está ausente', async () => {
    (redis.xack as jest.Mock).mockResolvedValue(1);

    await processBillingEvent('msg-3', ['newPlanType', 'PRO']);

    expect(invalidatePlanCache).not.toHaveBeenCalled();
    expect(redis.xack).toHaveBeenCalledWith('billing.plan_updated', 'auth-service-billing-events', 'msg-3');
  });
});
