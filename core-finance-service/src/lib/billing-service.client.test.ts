jest.mock('../config/env', () => ({
  env: { BILLING_SERVICE_URL: 'http://billing.test' },
}));

jest.mock('./redis', () => ({
  redis: { get: jest.fn(), set: jest.fn(), del: jest.fn() },
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'cid-123' })),
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { redis } from './redis';
import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';
import { BillingFeatureGateClient, type SubscriptionSnapshot } from './billing-service.client';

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
    (getLogContext as jest.Mock).mockReturnValue({ correlationId: 'cid-123' });
    (signInternalToken as jest.Mock).mockReturnValue('signed-internal-token');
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
      expect(global.fetch).toHaveBeenCalledWith(new URL('/internal/subscriptions/user-1/features', 'http://billing.test'), {
        headers: {
          'x-service-token': 'signed-internal-token',
          'x-correlation-id': 'cid-123',
        },
        signal: expect.any(AbortSignal),
      });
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

  describe('getFamilyMembership', () => {
    const membership = { userId: 'user-1', familyGroupId: 'group-1', memberIds: ['user-1', 'user-2'] };

    it('retorna do cache sem chamar fetch', async () => {
      (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(membership));
      expect(await client.getFamilyMembership('user-1')).toEqual(membership);
      expect(redis.get).toHaveBeenCalledWith('billing:family:user-1');
      expect(global.fetch).not.toHaveBeenCalled();
    });

    it('busca no billing e grava no cache quando não cacheado', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => membership });
      expect(await client.getFamilyMembership('user-1')).toEqual(membership);
      expect(global.fetch).toHaveBeenCalledWith(
        new URL('/internal/subscriptions/user-1/family', 'http://billing.test'),
        expect.objectContaining({ headers: expect.objectContaining({ 'x-service-token': 'signed-internal-token' }) }),
      );
      expect(redis.set).toHaveBeenCalledWith('billing:family:user-1', JSON.stringify(membership), 'EX', 300);
    });

    it('lança erro quando resposta não ok', async () => {
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });
      await expect(client.getFamilyMembership('user-1')).rejects.toThrow('family lookup failed with status 500');
    });
  });

  describe('status da assinatura', () => {
    it('mantém as features de uma assinatura em atraso (PAST_DUE é carência)', async () => {
      const pastDue: SubscriptionSnapshot = {
        userId: 'user-1',
        planType: 'PRO',
        effectivePlanType: 'PRO',
        status: 'PAST_DUE',
        features: [{ featureKey: 'ai_categorization', limit: null }],
        generatedAt: '2026-09-24T00:00:00.000Z',
      };
      (redis.get as jest.Mock).mockResolvedValue(null);
      (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => pastDue });

      await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
    });
  });

  describe('invalidateCache', () => {
    it('remove as chaves de features e de família do cache', async () => {
      await client.invalidateCache('user-1');
      expect(redis.del).toHaveBeenCalledWith('billing:subscription:user-1', 'billing:family:user-1');
    });
  });
});
