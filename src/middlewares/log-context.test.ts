import { withLogContext, logContextPlugin } from './log-context';
import { asyncLocalStorage } from '../lib/logger-instance';

function setup() {
  const hooks: Record<string, Function[]> = {};
  const fastify = {
    addHook: jest.fn((name: string, fn: Function) => {
      (hooks[name] ||= []).push(fn);
    }),
  } as any;
  return { fastify, hooks };
}

describe('logContextPlugin', () => {
  describe('withLogContext', () => {
    it('roda dentro do contexto mesclado com o store existente', () => {
      const existing = { correlationId: 'existing-id', userId: 'existing-user' };
      let captured: any;

      asyncLocalStorage.run(existing, () => {
        withLogContext({ userId: 'override-user' }, () => {
          captured = asyncLocalStorage.getStore();
        });
      });

      expect(captured?.correlationId).toBe('existing-id');
      expect(captured?.userId).toBe('override-user');
    });

    it('gera correlationId quando não há store', () => {
      let captured: any;
      withLogContext({ userId: 'no-store-user' }, () => {
        captured = asyncLocalStorage.getStore();
      });
      expect(typeof captured?.correlationId).toBe('string');
      expect(captured?.userId).toBe('no-store-user');
    });

    it('retorna o valor do callback', () => {
      expect(withLogContext({ userId: 'u1' }, () => 42)).toBe(42);
    });
  });

  describe('setup do plugin', () => {
    it('tem o símbolo skip-override', () => {
      expect((logContextPlugin as any)[Symbol.for('skip-override')]).toBe(true);
    });

    it('registra os hooks onRequest, onRoute e onResponse', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});
      expect(hooks['onRequest']).toHaveLength(1);
      expect(hooks['onRoute']).toHaveLength(1);
      expect(hooks['onResponse']).toHaveLength(1);
    });
  });

  describe('onRequest', () => {
    it('usa o correlationId do header quando presente', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const request = { headers: { 'x-correlation-id': 'my-corr-id' } } as any;
      const reply = { header: jest.fn() } as any;

      await hooks['onRequest'][0](request, reply);

      expect(request.correlationId).toBe('my-corr-id');
      expect(reply.header).toHaveBeenCalledWith('X-Correlation-ID', 'my-corr-id');
    });

    it('gera um UUID quando o header está ausente', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const request = { headers: {} } as any;
      const reply = { header: jest.fn() } as any;

      await hooks['onRequest'][0](request, reply);

      expect(typeof request.correlationId).toBe('string');
      expect(reply.header).toHaveBeenCalledWith('X-Correlation-ID', request.correlationId);
    });
  });

  describe('onRoute', () => {
    it('envelopa o handler para rodar dentro do AsyncLocalStorage', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      let contextInsideHandler: any;
      const originalHandler = jest.fn(async () => {
        contextInsideHandler = asyncLocalStorage.getStore();
        return 'handler result';
      });
      const routeOptions: any = { handler: originalHandler };

      hooks['onRoute'][0](routeOptions);

      const request = { correlationId: 'route-corr-id', user: { sub: 'route-user' }, url: '/route' } as any;
      const reply = {} as any;

      const result = await routeOptions.handler(request, reply);

      expect(result).toBe('handler result');
      expect(contextInsideHandler).toMatchObject({
        correlationId: 'route-corr-id',
        userId: 'route-user',
        route: '/route',
      });
      expect(request.userId).toBe('route-user');
    });

    it('gera correlationId quando a request não tem um', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const originalHandler = jest.fn(async () => 'ok');
      const routeOptions: any = { handler: originalHandler };
      hooks['onRoute'][0](routeOptions);

      const request = { user: null, url: '/no-corr' } as any;
      await routeOptions.handler(request, {} as any);

      expect(typeof request.correlationId).toBe('string');
    });

    it('ignora rotas sem handler função', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const routeOptions: any = { handler: undefined };
      hooks['onRoute'][0](routeOptions);

      expect(routeOptions.handler).toBeUndefined();
    });
  });

  describe('onResponse', () => {
    it('loga via request.log.debug com correlationId e status', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const log = { debug: jest.fn() };
      const request = {
        correlationId: 'resp-corr-id',
        userId: 'resp-user',
        method: 'GET',
        url: '/health',
        log,
      } as any;
      const reply = { statusCode: 200 } as any;

      hooks['onResponse'][0](request, reply);

      expect(log.debug).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: 'resp-corr-id', statusCode: 200 }),
        'GET /health - 200',
      );
    });

    it('usa request.user.sub quando userId não está setado', async () => {
      const { fastify, hooks } = setup();
      await logContextPlugin(fastify, {});

      const log = { debug: jest.fn() };
      const request = {
        correlationId: 'corr-456',
        user: { sub: 'fallback-sub' },
        method: 'POST',
        url: '/data',
        log,
      } as any;
      const reply = { statusCode: 201 } as any;

      hooks['onResponse'][0](request, reply);

      expect(log.debug).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'fallback-sub' }),
        'POST /data - 201',
      );
    });
  });
});
