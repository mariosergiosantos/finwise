import { requestLoggerPlugin } from './request-logger';

function buildMockApp() {
  const hooks: Record<string, Function[]> = {};

  return {
    addHook: jest.fn((name: string, fn: Function) => {
      if (!hooks[name]) hooks[name] = [];
      hooks[name].push(fn);
    }),
    _runHook: async (name: string, ...args: any[]) => {
      let result: any;
      for (const fn of hooks[name] || []) {
        result = await fn(...args);
      }
      return result;
    },
  };
}

function buildMockRequest(overrides: any = {}) {
  return {
    method: 'GET',
    url: '/test',
    query: {},
    user: overrides.user ?? null,
    log: {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    },
    ...overrides,
  };
}

function buildMockReply(statusCode = 200) {
  return { statusCode };
}

describe('requestLoggerPlugin', () => {
  it('should register onRequest and onSend hooks', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    expect(app.addHook).toHaveBeenCalledWith('onRequest', expect.any(Function));
    expect(app.addHook).toHaveBeenCalledWith('onSend', expect.any(Function));
  });

  it('should log request start on onRequest with userId from user.sub', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    const request = buildMockRequest({ user: { sub: 'user-123' }, query: { page: '1' } });
    await app._runHook('onRequest', request, buildMockReply());

    expect(request.log.debug).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', url: '/test', userId: 'user-123' }),
      expect.any(String)
    );
    expect((request as any).startTime).toBeDefined();
    expect((request as any).logUserId).toBe('user-123');
  });

  it('should handle request without user gracefully', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    const request = buildMockRequest({ user: null });
    await app._runHook('onRequest', request, buildMockReply());

    expect(request.log.debug).toHaveBeenCalled();
    expect((request as any).logUserId).toBeUndefined();
  });

  it('should log success response with info level on onSend', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    const request = buildMockRequest();
    (request as any).startTime = Date.now() - 50;
    (request as any).logUserId = 'user-1';
    const reply = buildMockReply(200);

    const payload = '{"ok":true}';
    const result = await app._runHook('onSend', request, reply, payload);

    expect(request.log.info).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 200, method: 'GET', url: '/test' }),
      expect.any(String)
    );
    expect(result).toBe(payload);
  });

  it('should log 4xx response with warn level on onSend', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    const request = buildMockRequest();
    (request as any).startTime = Date.now() - 10;
    const reply = buildMockReply(404);

    await app._runHook('onSend', request, reply, null);

    expect(request.log.warn).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 404 }),
      expect.any(String)
    );
  });

  it('should handle missing startTime in onSend gracefully', async () => {
    const app = buildMockApp();
    await requestLoggerPlugin(app as any);

    const request = buildMockRequest();
    const reply = buildMockReply(200);

    await expect(app._runHook('onSend', request, reply, null)).resolves.not.toThrow();
    expect(request.log.info).toHaveBeenCalled();
  });
});
