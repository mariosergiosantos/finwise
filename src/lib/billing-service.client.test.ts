jest.mock('../config/env', () => ({
  env: { BILLING_SERVICE_URL: 'http://billing.test', SERVICE_TOKEN: 'svc-token' },
}));

jest.mock('./redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
}));

import { redis } from './redis';
import { BillingFeatureGateClient } from './billing-service.client';

const client = new BillingFeatureGateClient();
const snapshot = {
  userId: 'user-1',
  planType: 'PRO',
  effectivePlanType: 'PRO',
  status: 'ACTIVE',
  features: [{ featureKey: 'budgets_active', limit: 10 }, { featureKey: 'ai_categorization', limit: null }],
  generatedAt: '2026-05-29',
};

describe('BillingFeatureGateClient', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    global.fetch = jest.fn();
  });

  describe('getSubscriptionInfo', () => {
    it('retorna do cache sem chamar fetch', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(snapshot));
      const result = await client.getSubscriptionInfo('user-1');
      expect(result).toEqual(snapshot);
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('busca no billing e grava no cache quando não cacheado', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => snapshot });
      const result = await client.getSubscriptionInfo('user-1');
      expect(result).toEqual(snapshot);
      expect(redis.set).toHaveBeenCalledWith('billing:subscription:user-1', JSON.stringify(snapshot), 'EX', 300);
    });

    it('lança erro quando resposta não ok', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 503 });
      await expect(client.getSubscriptionInfo('user-1')).rejects.toThrow('status 503');
    });
  });

  describe('hasFeatureAccess', () => {
    it('true quando feature presente, false caso contrário', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(snapshot));
      expect(await client.hasFeatureAccess('user-1', 'budgets_active')).toBe(true);
      expect(await client.hasFeatureAccess('user-1', 'inexistente')).toBe(false);
    });
  });

  describe('getFeatureLimit', () => {
    it('retorna o limite da feature ou undefined', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(snapshot));
      expect(await client.getFeatureLimit('user-1', 'budgets_active')).toBe(10);
      expect(await client.getFeatureLimit('user-1', 'ai_categorization')).toBeNull();
      expect(await client.getFeatureLimit('user-1', 'inexistente')).toBeUndefined();
    });
  });

  describe('invalidateCache', () => {
    it('remove a chave do cache', async () => {
      await client.invalidateCache('user-1');
      expect(redis.del).toHaveBeenCalledWith('billing:subscription:user-1');
    });
  });
});
