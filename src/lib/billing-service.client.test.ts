jest.mock('../config/env', () => ({
  env: { BILLING_SERVICE_URL: 'http://billing.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { getBillingSnapshot } from './billing-service.client';

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('getBillingSnapshot', () => {
  it('mapeia o snapshot do billing-service e deriva planName', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        userId: 'user-1',
        planType: 'PRO',
        effectivePlanType: 'FAMILY',
        status: 'ACTIVE',
        features: [{ featureKey: 'advanced_analytics', limit: null }],
        generatedAt: '2026-05-29',
      }),
    });

    const result = await getBillingSnapshot('user-1');

    expect(result).toMatchObject({
      planType: 'PRO',
      effectivePlanType: 'FAMILY',
      planName: 'Familia',
      status: 'ACTIVE',
      hadTrial: false,
      isFamilyMember: false,
    });
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/subscriptions/user-1/features');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
  });

  it('lança erro quando a resposta não é ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 503 });
    await expect(getBillingSnapshot('user-1')).rejects.toThrow('status 503');
  });
});
