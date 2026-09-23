import { BillingServiceClient } from './billing-service.client';
import { signInternalToken } from './internal-jwt';

const membership = { userId: 'user-1', familyGroupId: 'group-1', memberIds: ['user-1', 'user-2'] };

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
});
