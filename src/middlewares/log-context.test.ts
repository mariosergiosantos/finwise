import { withLogContext, logContextPlugin } from './log-context';
import { asyncLocalStorage } from '../lib/logger-instance';

describe('logContextPlugin middleware', () => {
  describe('withLogContext', () => {
    it('should run function inside merged context with existing store', () => {
      const existing = { correlationId: 'existing-id', userId: 'existing-user' };
      let captured: any;

      asyncLocalStorage.run(existing, () => {
        withLogContext({ userId: 'override-user' }, () => {
          captured = asyncLocalStorage.getStore();
        });
      });

      expect(captured?.correlationId).toBe('existing-id'); // preserved from outer
      expect(captured?.userId).toBe('override-user'); // overridden
    });

    it('should generate a correlationId when no store exists', () => {
      let captured: any;

      withLogContext({ userId: 'no-store-user' }, () => {
        captured = asyncLocalStorage.getStore();
      });

      expect(captured?.correlationId).toBeDefined();
      expect(typeof captured?.correlationId).toBe('string');
      expect(captured?.userId).toBe('no-store-user');
    });

    it('should return the value from the callback', () => {
      const result = withLogContext({ userId: 'u1' }, () => 42);
      expect(result).toBe(42);
    });

    it('should merge additional context fields', () => {
      let captured: any;

      withLogContext({ route: '/api/test', userId: 'test-user' }, () => {
        captured = asyncLocalStorage.getStore();
      });

      expect(captured?.route).toBe('/api/test');
      expect(captured?.userId).toBe('test-user');
    });
  });

  describe('logContextPlugin plugin setup', () => {
    it('should have skip-override symbol set to true', () => {
      expect((logContextPlugin as any)[Symbol.for('skip-override')]).toBe(true);
    });

    it('should add onRequest, onRoute, and onResponse hooks', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      expect(registeredHooks['onRequest']).toHaveLength(1);
      expect(registeredHooks['onRoute']).toHaveLength(1);
      expect(registeredHooks['onResponse']).toHaveLength(1);
    });

    it('onRequest hook should set correlationId from header when present', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const mockRequest = { headers: { 'x-correlation-id': 'my-corr-id' } } as any;
      const mockReply = { header: jest.fn() } as any;

      await registeredHooks['onRequest'][0](mockRequest, mockReply);

      expect(mockRequest.correlationId).toBe('my-corr-id');
      expect(mockReply.header).toHaveBeenCalledWith('X-Correlation-ID', 'my-corr-id');
    });

    it('onRequest hook should generate a UUID when x-correlation-id header is absent', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const mockRequest = { headers: {} } as any;
      const mockReply = { header: jest.fn() } as any;

      await registeredHooks['onRequest'][0](mockRequest, mockReply);

      expect(mockRequest.correlationId).toBeDefined();
      expect(typeof mockRequest.correlationId).toBe('string');
    });

    it('onRoute hook should wrap handler to run inside async local storage', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const originalHandler = jest.fn().mockResolvedValue('handler result');
      const routeOptions = { handler: originalHandler };

      registeredHooks['onRoute'][0](routeOptions);

      const mockRequest = {
        correlationId: 'route-corr-id',
        user: { sub: 'route-user' },
        url: '/route',
      } as any;
      const mockReply = {} as any;

      const result = await routeOptions.handler(mockRequest, mockReply);

      expect(originalHandler).toHaveBeenCalledWith(mockRequest, mockReply);
      expect(result).toBe('handler result');
    });

    it('onRoute hook handler should generate correlationId when not present on request', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const originalHandler = jest.fn().mockResolvedValue('ok');
      const routeOptions = { handler: originalHandler };
      registeredHooks['onRoute'][0](routeOptions);

      const mockRequest = {
        // no correlationId
        user: null,
        url: '/no-corr',
      } as any;
      const mockReply = {} as any;

      await routeOptions.handler(mockRequest, mockReply);

      expect(mockRequest.correlationId).toBeDefined();
    });

    it('onResponse hook should call request.log.debug', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const mockLog = { debug: jest.fn() };
      const mockRequest = {
        correlationId: 'resp-corr-id',
        userId: 'resp-user',
        user: { sub: 'resp-sub' },
        method: 'GET',
        url: '/health',
        log: mockLog,
      } as any;
      const mockReply = { statusCode: 200 } as any;

      registeredHooks['onResponse'][0](mockRequest, mockReply);

      expect(mockLog.debug).toHaveBeenCalledWith(
        expect.objectContaining({
          correlationId: 'resp-corr-id',
          statusCode: 200,
        }),
        'GET /health - 200'
      );
    });

    it('onResponse hook should use request.user.sub when userId is not set on request', async () => {
      const registeredHooks: Record<string, Function[]> = {};
      const mockFastify = {
        addHook: jest.fn((name: string, fn: Function) => {
          if (!registeredHooks[name]) registeredHooks[name] = [];
          registeredHooks[name].push(fn);
        }),
      };

      await logContextPlugin(mockFastify, {});

      const mockLog = { debug: jest.fn() };
      const mockRequest = {
        correlationId: 'corr-456',
        // no userId property
        user: { sub: 'fallback-sub' },
        method: 'POST',
        url: '/data',
        log: mockLog,
      } as any;
      const mockReply = { statusCode: 201 } as any;

      registeredHooks['onResponse'][0](mockRequest, mockReply);

      expect(mockLog.debug).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'fallback-sub' }),
        'POST /data - 201'
      );
    });
  });
});
