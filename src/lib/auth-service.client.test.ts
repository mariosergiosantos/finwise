import { getInternalUserByEmail, getInternalUserById, getInternalNotificationPreferences } from './auth-service.client';
import { runWithLogContext } from './logger-instance';

describe('getInternalUserByEmail', () => {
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
        id: 'user-1',
        email: 'user@example.com',
        deletedAt: null,
        purgeScheduledAt: null,
        createdAt: '2024-01-01T00:00:00.000Z',
        updatedAt: '2024-01-01T00:00:00.000Z',
      }),
    });

    await runWithLogContext({ correlationId: 'correlation-http' }, async () => {
      await expect(getInternalUserByEmail('user@example.com')).resolves.toMatchObject({
        id: 'user-1',
      });
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.any(URL),
      expect.objectContaining({
        headers: expect.objectContaining({
          'x-service-token': expect.stringMatching(/^[\w-]+\.[\w-]+\.[\w-]+$/),
          'x-correlation-id': 'correlation-http',
        }),
      }),
    );
  });

  it('returns null for missing users and throws for service errors', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 404,
    });

    await expect(getInternalUserByEmail('missing@example.com')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
    });

    await expect(getInternalUserByEmail('error@example.com')).rejects.toThrow(
      'Auth service lookup failed with status 503',
    );
  });
});

describe('getInternalUserById', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('resolves the user snapshot by id', async () => {
    fetchMock.mockResolvedValue({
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
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/internal/users/user-1');
  });

  it('returns null for missing users and throws for service errors', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(getInternalUserById('missing')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(getInternalUserById('user-1')).rejects.toThrow('Auth service lookup failed with status 503');
  });
});

describe('getInternalNotificationPreferences', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('resolves the notification preferences snapshot by id', async () => {
    const notificationPreferences = {
      phoneNumber: '+5511999999999',
      emailEnabled: true,
      smsEnabled: false,
      whatsappEnabled: false,
      pushEnabled: false,
    };

    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ userId: 'user-1', notificationPreferences }),
    });

    await expect(getInternalNotificationPreferences('user-1')).resolves.toEqual(notificationPreferences);
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/internal/users/user-1/notification-preferences');
  });

  it('returns null for missing users and throws for service errors', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, status: 404 });
    await expect(getInternalNotificationPreferences('missing')).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce({ ok: false, status: 503 });
    await expect(getInternalNotificationPreferences('user-1')).rejects.toThrow(
      'Auth service lookup failed with status 503',
    );
  });
});
