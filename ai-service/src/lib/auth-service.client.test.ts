jest.mock('../config/env', () => ({
  env: {
    AUTH_SERVICE_URL: 'http://auth.test',
  },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { getInternalUserConsent } from './auth-service.client';
import { runWithLogContext } from './logger-instance';

describe('getInternalUserConsent', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('propagates the current correlation id to auth-service', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        userId: 'user-1',
        consents: {
          cookiesFunctional: true,
          cookiesAnalytics: false,
          marketingEmails: false,
          aiProcessing: true,
          updatedAt: '2026-05-01T00:00:00.000Z',
        },
      }),
    });

    await runWithLogContext({ correlationId: 'correlation-auth' }, async () => {
      await expect(getInternalUserConsent('user-1')).resolves.toMatchObject({
        aiProcessing: true,
      });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-service-token': 'signed-internal-token',
          'x-correlation-id': 'correlation-auth',
        }),
      }),
    );
  });

  it('returns null for 404 and throws for service errors', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });

    await expect(getInternalUserConsent('missing-user')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });

    await expect(getInternalUserConsent('user-1')).rejects.toThrow(
      'Auth service consent lookup failed with status 503',
    );
  });
});
