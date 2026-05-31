jest.mock('../config/env', () => ({
  env: { AUTH_SERVICE_URL: 'http://auth.test', SERVICE_TOKEN: 'svc-token' },
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'cid-auth' })),
}));

import { getInternalUserConsent } from './auth-service.client';

const consents = {
  cookiesFunctional: true,
  cookiesAnalytics: false,
  marketingEmails: false,
  aiProcessing: true,
  updatedAt: '2026-05-29',
};

describe('getInternalUserConsent', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('retorna consents quando resposta ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({ userId: 'user-1', consents }) });
    const result = await getInternalUserConsent('user-1');
    expect(result).toEqual(consents);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/users/user-1/consent');
    expect(opts.headers['x-service-token']).toBe('svc-token');
    expect(opts.headers['x-correlation-id']).toBe('cid-auth');
  });

  it('retorna null quando 404', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 404 });
    expect(await getInternalUserConsent('user-1')).toBeNull();
  });

  it('lança erro quando resposta não ok (e não 404)', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 500 });
    await expect(getInternalUserConsent('user-1')).rejects.toThrow('status 500');
  });
});
