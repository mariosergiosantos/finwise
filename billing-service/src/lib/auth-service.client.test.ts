import { getInternalUserByEmail, getInternalUserById, getInternalNotificationPreferences, getInternalUsersByIds } from './auth-service.client';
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

describe('getInternalUsersByIds', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('returns an empty list without calling auth-service when no ids are given', async () => {
    await expect(getInternalUsersByIds([])).resolves.toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts the ids and returns the user labels', async () => {
    const users = [{ id: 'user-1', email: 'user@example.com', displayName: 'User' }];
    fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ users }) });

    await expect(getInternalUsersByIds(['user-1'])).resolves.toEqual(users);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain('/internal/users/batch');
    expect(init).toMatchObject({ method: 'POST', body: JSON.stringify({ ids: ['user-1'] }) });
  });

  it('throws when auth-service fails', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500 });
    await expect(getInternalUsersByIds(['user-1'])).rejects.toThrow('Auth service batch lookup failed with status 500');
  });
});

describe('getInternalUsersByIds em lotes', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    global.fetch = fetchMock as any;
  });

  it('remove repetidos e divide em lotes de ate 10 ids', async () => {
    fetchMock.mockImplementation(async (_url: URL, init: RequestInit) => {
      const { ids } = JSON.parse(String(init.body)) as { ids: string[] };
      return { ok: true, status: 200, json: async () => ({ users: ids.map((id) => ({ id, email: `${id}@x.com`, displayName: null })) }) };
    });
    const ids = Array.from({ length: 12 }, (_, index) => `user-${index}`);

    const users = await getInternalUsersByIds([...ids, 'user-0']);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body)).ids).toHaveLength(10);
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body)).ids).toHaveLength(2);
    expect(users.map((user) => user.id)).toEqual(ids);
  });
});
