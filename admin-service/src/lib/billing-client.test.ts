jest.mock('../config/env', () => ({
  env: { BILLING_SERVICE_URL: 'http://billing.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { billingClient } from './billing-client';

const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => {
  global.fetch = jest.fn();
});

function mockFetch(value: any) {
  (global.fetch as jest.Mock).mockResolvedValue(value);
}

describe('billingClient', () => {
  it('GET sem admin não envia headers de acting admin', async () => {
    mockFetch({ status: 200, ok: true, json: async () => [{ id: 'p1' }] });
    const result = await billingClient.listPlans();
    expect(result).toEqual([{ id: 'p1' }]);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://billing.test/internal/admin/plans');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['X-Acting-Admin-Id']).toBeUndefined();
    expect(opts.body).toBeUndefined();
  });

  it('POST com admin envia headers de acting admin e body', async () => {
    mockFetch({ status: 201, ok: true, json: async () => ({ id: 'p1' }) });
    await billingClient.createPlan({ name: 'Pro' }, admin);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://billing.test/internal/admin/plans');
    expect(opts.method).toBe('POST');
    expect(opts.headers['X-Acting-Admin-Id']).toBe('admin-1');
    expect(opts.headers['X-Acting-Admin-Role']).toBe('SUPERADMIN');
    expect(JSON.parse(opts.body)).toEqual({ name: 'Pro' });
  });

  it('status 204 retorna objeto vazio sem parsear JSON', async () => {
    const json = jest.fn();
    mockFetch({ status: 204, ok: true, json });
    const result = await billingClient.deletePromotion('p1', admin);
    expect(result).toEqual({});
    expect(json).not.toHaveBeenCalled();
  });

  it('resposta não-ok lança ServiceError com a mensagem do serviço', async () => {
    mockFetch({ status: 409, ok: false, json: async () => ({ message: 'Conflito' }) });
    await expect(billingClient.getPlan('p1')).rejects.toMatchObject({ statusCode: 409, message: 'Conflito' });
  });

  it('resposta não-ok usa mensagem padrão quando ausente', async () => {
    mockFetch({ status: 500, ok: false, json: async () => ({}) });
    await expect(billingClient.getPlan('p1')).rejects.toMatchObject({ statusCode: 500, message: 'Erro no billing-service' });
  });

  it('listPromotions monta query string ignorando valores undefined', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ promotions: [] }) });
    await billingClient.listPromotions({ status: 'ACTIVE', page: undefined, limit: 10 }, admin);
    const [url] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('/promotions?');
    expect(url).toContain('status=ACTIVE');
    expect(url).toContain('limit=10');
    expect(url).not.toContain('page=');
  });

  it('listPromotions sem filtros não adiciona query string', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ promotions: [] }) });
    await billingClient.listPromotions({}, admin);
    const [url] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://billing.test/internal/admin/promotions');
  });

  it('listCoupons inclui promotionId quando informado e omite quando não', async () => {
    mockFetch({ status: 200, ok: true, json: async () => [] });
    await billingClient.listCoupons({ promotionId: 'p1' }, admin);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toContain('/coupons?promotionId=p1');

    (global.fetch as jest.Mock).mockClear();
    mockFetch({ status: 200, ok: true, json: async () => [] });
    await billingClient.listCoupons({}, admin);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe('http://billing.test/internal/admin/coupons');
  });

  it('exercita os demais métodos delegando para call()', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({}) });
    const body = { x: 1 };
    await Promise.all([
      billingClient.updatePlan('p1', body, admin),
      billingClient.updatePlanStatus('p1', body, admin),
      billingClient.replacePlanFeatures('p1', body, admin),
      billingClient.getPromotion('pr1', admin),
      billingClient.createPromotion(body, admin),
      billingClient.updatePromotion('pr1', body, admin),
      billingClient.updatePromotionStatus('pr1', body, admin),
      billingClient.createCoupon(body, admin),
      billingClient.revokeCoupon('c1', admin),
      billingClient.getCouponUsage('CODE', admin),
      billingClient.getUserSubscription('u1', admin),
      billingClient.overrideSubscription('u1', body, admin),
      billingClient.applyCouponToUser('u1', body, admin),
      billingClient.listFeatures(admin),
      billingClient.createFeature(body, admin),
      billingClient.updateFeature('f1', body, admin),
      billingClient.deleteFeature('f1', admin),
    ]);
    const urls = (global.fetch as jest.Mock).mock.calls.map((c) => `${c[1].method} ${c[0]}`);
    expect(urls).toContain('PATCH http://billing.test/internal/admin/plans/p1/status');
    expect(urls).toContain('PUT http://billing.test/internal/admin/plans/p1/features');
    expect(urls).toContain('POST http://billing.test/internal/admin/users/u1/subscription/override');
    expect(urls).toContain('GET http://billing.test/internal/admin/coupons/CODE/usage');
    expect(urls).toContain('GET http://billing.test/internal/admin/features');
    expect(urls).toContain('POST http://billing.test/internal/admin/features');
    expect(urls).toContain('PUT http://billing.test/internal/admin/features/f1');
    expect(urls).toContain('DELETE http://billing.test/internal/admin/features/f1');
  });

  it('listFeatures sem admin não envia headers de acting admin', async () => {
    mockFetch({ status: 200, ok: true, json: async () => [{ id: 'f1' }] });
    const result = await billingClient.listFeatures();
    expect(result).toEqual([{ id: 'f1' }]);
    const [, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(opts.headers['X-Acting-Admin-Id']).toBeUndefined();
  });

  it('getBillingMetrics inclui months na query string quando informado', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ snapshot: {}, revenueByMonth: [] }) });
    await billingClient.getBillingMetrics({ months: 3 }, admin);
    const [url] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://billing.test/internal/admin/metrics?months=3');
  });

  it('getBillingMetrics sem months não adiciona query string', async () => {
    mockFetch({ status: 200, ok: true, json: async () => ({ snapshot: {}, revenueByMonth: [] }) });
    await billingClient.getBillingMetrics({});
    const [url] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://billing.test/internal/admin/metrics');
  });
});
