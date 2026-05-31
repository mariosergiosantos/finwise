import { requestLoggerPlugin } from './request-logger';

describe('requestLoggerPlugin', () => {
  async function registerHooks() {
    const hooks: Record<string, Function> = {};
    const app = {
      addHook: jest.fn((name: string, hook: Function) => {
        hooks[name] = hook;
      }),
    };

    await requestLoggerPlugin(app as any);

    return hooks;
  }

  function makeRequest(overrides: Record<string, unknown> = {}) {
    return {
      method: 'GET',
      url: '/plans',
      query: { page: '1' },
      correlationId: 'correlation-1',
      user: { sub: 'user-1' },
      log: {
        debug: jest.fn(),
        info: jest.fn(),
        warn: jest.fn(),
      },
      ...overrides,
    } as any;
  }

  it('logs request start and successful response with correlation id', async () => {
    const hooks = await registerHooks();
    const request = makeRequest();
    const reply = { statusCode: 200 };

    await hooks.onRequest(request, reply);
    const payload = await hooks.onSend(request, reply, 'payload');

    expect(payload).toBe('payload');
    expect(request.log.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        method: 'GET',
        url: '/plans',
        query: { page: '1' },
        userId: 'user-1',
      }),
      'GET /plans - New request',
    );
    expect(request.log.info).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        statusCode: 200,
        userId: 'user-1',
      }),
      expect.stringContaining('GET /plans - Completed with status 200'),
    );
  });

  it('logs error responses as warnings and reads user id available after onRequest', async () => {
    const hooks = await registerHooks();
    const request = makeRequest({ query: {}, user: undefined });
    const reply = { statusCode: 500 };

    await hooks.onRequest(request, reply);
    request.user = { id: 'late-user' };
    await hooks.onSend(request, reply, undefined);

    expect(request.log.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        query: undefined,
        userId: undefined,
      }),
      'GET /plans - New request',
    );
    expect(request.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        statusCode: 500,
        userId: 'late-user',
      }),
      expect.stringContaining('GET /plans - Completed with status 500'),
    );
  });
});
