jest.mock('../config/env', () => ({
  env: { AUTH_SERVICE_URL: 'http://auth.test' },
}));

jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'cid-auth' })),
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { getInternalUserById, getInternalUserConsent, getInternalNotificationPreferences } from './auth-service.client';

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
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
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

describe('getInternalUserById', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('resolve o snapshot do usuário por id', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: 'user-1',
        email: 'user@example.com',
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
      }),
    });

    await expect(getInternalUserById('user-1')).resolves.toMatchObject({ email: 'user@example.com' });
    const [url] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/users/user-1');
  });

  it('retorna null para usuário inexistente e lança para outros erros', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(getInternalUserById('missing')).resolves.toBeNull();

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(getInternalUserById('user-1')).rejects.toThrow('Auth service lookup failed with status 503');
  });
});

describe('getInternalNotificationPreferences', () => {
  beforeEach(() => {
    global.fetch = jest.fn();
  });

  it('resolve as preferencias de notificacao do usuario', async () => {
    const notificationPreferences = {
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      pushEnabled: false,
    };

    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ userId: 'user-1', notificationPreferences }),
    });

    await expect(getInternalNotificationPreferences('user-1')).resolves.toEqual(notificationPreferences);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/users/user-1/notification-preferences');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toBe('cid-auth');
  });

  it('retorna null para usuário inexistente e lança para outros erros', async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(getInternalNotificationPreferences('missing')).resolves.toBeNull();

    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(getInternalNotificationPreferences('user-1')).rejects.toThrow(
      'Auth service lookup failed with status 503',
    );
  });
});
