import fastify from 'fastify';
import { getLogContext } from '../lib/logger-instance';
import { logContextPlugin, withLogContext } from './log-context';

describe('logContextPlugin', () => {
  it('gera X-Correlation-ID quando o header nao vem na requisicao', async () => {
    const app = fastify({ logger: false });

    await app.register(logContextPlugin);
    app.get('/health', async () => ({ correlationId: getLogContext().correlationId }));

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-correlation-id']).toEqual(expect.any(String));
    expect(response.json().correlationId).toBe(response.headers['x-correlation-id']);
  });

  it('reusa x-correlation-id recebido e expoe o contexto para o handler', async () => {
    const app = fastify({ logger: false });

    await app.register(logContextPlugin);
    app.get('/health', async () => ({
      correlationId: getLogContext().correlationId,
      route: getLogContext().route,
    }));

    const response = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { 'x-correlation-id': 'cid-in' },
    });

    expect(response.headers['x-correlation-id']).toBe('cid-in');
    expect(response.json()).toEqual({ correlationId: 'cid-in', route: '/health' });
  });

  it('withLogContext mescla contexto e retorna resultado do callback', () => {
    const result = withLogContext({ correlationId: 'cid', userId: 'u1' }, () => ({
      context: getLogContext(),
      value: 42,
    }));

    expect(result).toEqual({
      context: expect.objectContaining({ correlationId: 'cid', userId: 'u1' }),
      value: 42,
    });
  });

  it('aceita x-correlation-id com header array', async () => {
    const hooks: Record<string, Function[]> = {};
    const app = {
      addHook: jest.fn((name: string, fn: Function) => {
        hooks[name] = [...(hooks[name] || []), fn];
      }),
    };

    await logContextPlugin(app);

    const request = { headers: { 'x-correlation-id': ['cid-array'] } } as any;
    const reply = { header: jest.fn() } as any;

    await hooks.onRequest[0](request, reply);

    expect(request.correlationId).toBe('cid-array');
    expect(reply.header).toHaveBeenCalledWith('X-Correlation-ID', 'cid-array');
  });

  it('gera contexto no handler quando request ainda nao tem correlationId', async () => {
    const hooks: Record<string, Function[]> = {};
    const app = {
      addHook: jest.fn((name: string, fn: Function) => {
        hooks[name] = [...(hooks[name] || []), fn];
      }),
    };

    await logContextPlugin(app);

    const routeOptions: any = {
      handler: jest.fn(async () => getLogContext()),
    };
    hooks.onRoute[0](routeOptions);

    const request = { headers: {}, user: { sub: 'u1' }, url: '/wrapped' } as any;
    const result = await routeOptions.handler(request, {} as any);

    expect(request.correlationId).toEqual(expect.any(String));
    expect(request.userId).toBe('u1');
    expect(result).toEqual(expect.objectContaining({ correlationId: request.correlationId, userId: 'u1' }));
  });

  it('onResponse usa user.sub quando request.userId nao foi populado', async () => {
    const hooks: Record<string, Function[]> = {};
    const app = {
      addHook: jest.fn((name: string, fn: Function) => {
        hooks[name] = [...(hooks[name] || []), fn];
      }),
    };

    await logContextPlugin(app);

    const debug = jest.fn();
    hooks.onResponse[0]({
      correlationId: 'cid',
      user: { sub: 'fallback-user' },
      method: 'GET',
      url: '/health',
      log: { debug },
    } as any, { statusCode: 200 } as any);

    expect(debug).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'cid', userId: 'fallback-user', statusCode: 200 }),
      'GET /health - 200',
    );
  });
});
