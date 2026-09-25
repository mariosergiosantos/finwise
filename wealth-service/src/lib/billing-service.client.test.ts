import { BillingServiceClient } from './billing-service.client';
import { signInternalToken } from './internal-jwt';

const membership = { userId: 'user-1', familyGroupId: 'group-1', memberIds: ['user-1', 'user-2'] };
const snapshot = {
  userId: 'user-1',
  planType: 'PRO',
  effectivePlanType: 'PRO',
  status: 'ACTIVE',
  features: [{ featureKey: 'wealth_management', limit: null }],
  generatedAt: '2026-09-24T00:00:00.000Z',
};

describe('BillingServiceClient', () => {
  const fetchMock = jest.fn();
  let client: BillingServiceClient;

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
    client = new BillingServiceClient();
  });

  it('consulta o billing com JWT interno a cada chamada (sem cache local)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => membership });

    await expect(client.getFamilyMembership('user-1')).resolves.toEqual(membership);
    await expect(client.getFamilyMembership('user-1')).resolves.toEqual(membership);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://billing.test/internal/subscriptions/user-1/family');
    expect(init.headers['x-service-token']).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
  });

  it('lanca erro quando o billing responde com falha', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 503 });

    await expect(client.getFamilyMembership('user-1')).rejects.toThrow('status 503');
  });

  it('assina o token interno com emissor e destino', () => {
    const [, body] = signInternalToken('billing-service').split('.');
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));

    expect(payload).toMatchObject({ iss: 'wealth-service', aud: 'billing-service' });
    expect(payload.exp - payload.iat).toBe(90);
  });

  it('busca o snapshot de features no billing a cada chamada (sem cache local)', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => snapshot });

    await expect(client.getSubscriptionInfo('user-1')).resolves.toEqual(snapshot);
    await client.getSubscriptionInfo('user-1');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe('http://billing.test/internal/subscriptions/user-1/features');
    expect(init.headers['x-service-token']).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(init.signal).toBeDefined();
  });

  it('hasFeatureAccess: true quando a feature esta no plano', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => snapshot });

    await expect(client.hasFeatureAccess('user-1', 'wealth_management')).resolves.toBe(true);
  });

  it('hasFeatureAccess: false quando a feature nao esta no plano', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...snapshot, features: [] }) });

    await expect(client.hasFeatureAccess('user-1', 'wealth_management')).resolves.toBe(false);
  });

  it('lanca erro quando o billing falha na consulta de features', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });

    await expect(client.getSubscriptionInfo('user-1')).rejects.toThrow(
      'Billing service feature lookup failed with status 500',
    );
  });
});
