import fastify from 'fastify';
import { getLogContext } from '../lib/logger-instance';
import { logContextPlugin } from './log-context';

describe('logContextPlugin', () => {
  it('accepts correlation id headers represented as arrays', async () => {
    const hooks: Record<string, Function> = {};
    await logContextPlugin({
      addHook: jest.fn((name: string, hook: Function) => {
        hooks[name] = hook;
      }),
    });
    const request = {
      headers: { 'x-correlation-id': ['correlation-array'] },
    };
    const reply = {
      header: jest.fn(),
    };

    await hooks.onRequest(request, reply);

    expect((request as any).correlationId).toBe('correlation-array');
    expect(reply.header).toHaveBeenCalledWith('X-Correlation-ID', 'correlation-array');
  });

  it('reuses an incoming correlation id and exposes it in ALS and the response header', async () => {
    const app = fastify({ logger: false });
    await app.register(logContextPlugin);

    app.get('/context', async (request) => {
      return {
        context: getLogContext(),
        requestCorrelationId: (request as any).correlationId,
      };
    });

    const response = await app.inject({
      method: 'GET',
      url: '/context',
      headers: { 'x-correlation-id': 'correlation-from-client' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-correlation-id']).toBe('correlation-from-client');
    expect(response.json()).toEqual({
      context: {
        correlationId: 'correlation-from-client',
        route: '/context',
      },
      requestCorrelationId: 'correlation-from-client',
    });
  });

  it('generates a correlation id and captures user id after auth hooks run', async () => {
    const app = fastify({ logger: false });
    await app.register(logContextPlugin);

    app.get('/protected', {
      preHandler: async (request) => {
        (request as any).user = { sub: 'user-1' };
      },
    }, async () => {
      return getLogContext();
    });

    const response = await app.inject({
      method: 'GET',
      url: '/protected',
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-correlation-id']).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(response.json()).toEqual({
      correlationId: response.headers['x-correlation-id'],
      userId: 'user-1',
      route: '/protected',
    });
  });

  it('captures user id from id when sub is absent', async () => {
    const app = fastify({ logger: false });
    await app.register(logContextPlugin);

    app.get('/protected-by-id', {
      preHandler: async (request) => {
        (request as any).user = { id: 'user-by-id' };
      },
    }, async () => {
      return getLogContext();
    });

    const response = await app.inject({
      method: 'GET',
      url: '/protected-by-id',
      headers: { 'x-correlation-id': 'correlation-by-id' },
    });

    expect(response.json()).toEqual({
      correlationId: 'correlation-by-id',
      userId: 'user-by-id',
      route: '/protected-by-id',
    });
  });
});
