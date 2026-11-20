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

  // Antes hadTrial/trialEndsAt/familia/cancelamento eram FIXOS (false/null): o /auth/me nunca informava o teste
  // nem o cancelamento, e o banner de "teste acabando" nunca tinha dado para aparecer.
  it('repassa teste, família e cancelamento que o billing informa', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({
        userId: 'user-1',
        planType: 'PRO',
        effectivePlanType: 'PRO',
        status: 'TRIAL',
        features: [],
        hadTrial: true,
        trialEndsAt: '2026-11-25T00:00:00.000Z',
        daysLeftInTrial: 5,
        isFamilyMember: true,
        familyGroupId: '33333333-3333-4333-8333-333333333333',
        isFamilyOwner: false,
        currentPeriodEnd: '2026-12-20T00:00:00.000Z',
        cancelAtPeriodEnd: true,
        generatedAt: '2026-11-20',
      }),
    });

    const result = await getBillingSnapshot('user-1');

    expect(result).toMatchObject({
      hadTrial: true,
      trialEndsAt: '2026-11-25T00:00:00.000Z',
      daysLeftInTrial: 5,
      isFamilyMember: true,
      familyGroupId: '33333333-3333-4333-8333-333333333333',
      isFamilyOwner: false,
      currentPeriodEnd: '2026-12-20T00:00:00.000Z',
      cancelAtPeriodEnd: true,
    });
  });

  it('um billing antigo (sem os campos novos) cai em valores neutros', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ userId: 'user-1', planType: 'FREE', effectivePlanType: 'FREE', status: 'ACTIVE', features: [], generatedAt: 'x' }),
    });

    const result = await getBillingSnapshot('user-1');

    expect(result).toMatchObject({
      hadTrial: false,
      trialEndsAt: null,
      daysLeftInTrial: null,
      isFamilyMember: false,
      familyGroupId: null,
      isFamilyOwner: false,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
    });
  });

  it('lança erro quando a resposta não é ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 503 });
    await expect(getBillingSnapshot('user-1')).rejects.toThrow('status 503');
  });
});
