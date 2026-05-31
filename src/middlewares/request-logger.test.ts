import fastify from 'fastify';
import { requestLoggerPlugin } from './request-logger';

describe('requestLoggerPlugin', () => {
  it('loga inicio e fim da request com status de sucesso', async () => {
    const debug = jest.fn();
    const info = jest.fn();
    const warn = jest.fn();
    const app = fastify({ logger: false });

    app.addHook('onRequest', async (request) => {
      request.log = { ...request.log, debug, info, warn } as any;
    });
    await app.register(requestLoggerPlugin);
    app.get('/ok', async () => ({ ok: true }));

    const response = await app.inject('/ok?foo=bar');

    expect(response.statusCode).toBe(200);
    expect(debug).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', url: '/ok?foo=bar', query: { foo: 'bar' } }),
      'GET /ok?foo=bar - New request',
    );
    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'GET', url: '/ok?foo=bar', statusCode: 200 }),
      expect.stringContaining('GET /ok?foo=bar - Completed with status 200'),
    );
    expect(warn).not.toHaveBeenCalled();
  });

  it('usa warn para respostas com erro e captura userId definido depois do onRequest', async () => {
    const debug = jest.fn();
    const info = jest.fn();
    const warn = jest.fn();
    const app = fastify({ logger: false });

    app.addHook('onRequest', async (request) => {
      request.log = { ...request.log, debug, info, warn } as any;
    });
    await app.register(requestLoggerPlugin);
    app.addHook('preHandler', async (request) => {
      request.user = { sub: 'user-1' } as any;
    });
    app.get('/fail', async (_request, reply) => reply.status(418).send({ message: 'fail' }));

    const response = await app.inject('/fail');

    expect(response.statusCode).toBe(418);
    expect(warn).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 418, userId: 'user-1' }),
      expect.stringContaining('GET /fail - Completed with status 418'),
    );
    expect(info).not.toHaveBeenCalled();
  });

  it('cobre query vazia, user.id e fallback de startTime', async () => {
    const hooks: Record<string, Function[]> = {};
    const app = {
      addHook: jest.fn((name: string, fn: Function) => {
        hooks[name] = [...(hooks[name] || []), fn];
      }),
    } as any;
    const debug = jest.fn();
    const info = jest.fn();

    await requestLoggerPlugin(app);

    const request = {
      method: 'GET',
      url: '/empty',
      query: {},
      user: { id: 'user-id' },
      log: { debug, info, warn: jest.fn() },
    } as any;

    await hooks.onRequest[0](request);
    expect(debug).toHaveBeenCalledWith(
      expect.objectContaining({ query: undefined, userId: 'user-id' }),
      'GET /empty - New request',
    );

    delete request.startTime;
    await hooks.onSend[0](request, { statusCode: 204 }, '');

    expect(info).toHaveBeenCalledWith(
      expect.objectContaining({ statusCode: 204, userId: 'user-id' }),
      expect.stringContaining('GET /empty - Completed with status 204'),
    );
  });
});
