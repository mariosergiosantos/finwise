jest.mock('../config/env', () => ({
  env: {
    BILLING_SERVICE_URL: 'http://billing.test',
  },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

jest.mock('./redis', () => ({
  redis: {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  },
}));

import { redis } from './redis';
import { BillingFeatureGateClient, type SubscriptionSnapshot } from './billing-service.client';
import { runWithLogContext } from './logger-instance';

describe('BillingFeatureGateClient', () => {
  const fetchMock = jest.fn();
  const client = new BillingFeatureGateClient();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
    (redis.get as jest.Mock).mockResolvedValue(null);
    (redis.set as jest.Mock).mockResolvedValue('OK');
  });

  it('returns cached subscription info without calling billing-service', async () => {
    const cached = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'ACTIVE',
      features: [{ featureKey: 'ai_categorization', limit: null }],
      generatedAt: '2026-05-01T00:00:00.000Z',
    };
    (redis.get as jest.Mock).mockResolvedValue(JSON.stringify(cached));

    await expect(client.getSubscriptionInfo('user-1')).resolves.toEqual(cached);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('propagates the current correlation id to billing-service and caches the response', async () => {
    const payload = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'ACTIVE',
      features: [{ featureKey: 'ai_categorization', limit: null }],
      generatedAt: '2026-05-01T00:00:00.000Z',
    };
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => payload,
    });

    await runWithLogContext({ correlationId: 'correlation-billing' }, async () => {
      await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-service-token': 'signed-internal-token',
          'x-correlation-id': 'correlation-billing',
        }),
      }),
    );
    expect(redis.set).toHaveBeenCalledWith(
      'billing:subscription:user-1',
      JSON.stringify(payload),
      'EX',
      300,
    );
  });

  it('keeps feature access for a PAST_DUE subscription (grace period)', async () => {
    const pastDue: SubscriptionSnapshot = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'PAST_DUE',
      features: [{ featureKey: 'ai_categorization', limit: null }],
      generatedAt: '2026-09-24T00:00:00.000Z',
    };
    fetchMock.mockResolvedValue({ ok: true, json: async () => pastDue });

    await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);
  });

  it('throws when billing-service returns an error', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 502 });

    await expect(client.getSubscriptionInfo('user-1')).rejects.toThrow(
      'Billing service feature lookup failed with status 502',
    );
  });

  it('invalidateCache apaga a chave de features do usuário no Redis', async () => {
    (redis.del as jest.Mock).mockResolvedValue(1);

    await client.invalidateCache('user-1');

    expect(redis.del).toHaveBeenCalledWith('billing:subscription:user-1');
  });

  it('depois do invalidateCache a próxima consulta vai ao billing-service', async () => {
    const payload = {
      userId: 'user-1',
      planType: 'PRO',
      effectivePlanType: 'PRO',
      status: 'ACTIVE',
      features: [{ featureKey: 'ai_categorization', limit: null }],
      generatedAt: '2026-09-24T00:00:00.000Z',
    };
    (redis.del as jest.Mock).mockResolvedValue(1);
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => payload });

    await client.invalidateCache('user-1');
    await expect(client.hasFeatureAccess('user-1', 'ai_categorization')).resolves.toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
