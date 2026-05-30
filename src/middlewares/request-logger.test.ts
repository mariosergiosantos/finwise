import { requestLoggerPlugin } from './request-logger';

function setup() {
  const hooks: Record<string, Function[]> = {};
  const app = {
    addHook: jest.fn((name: string, fn: Function) => {
      (hooks[name] ||= []).push(fn);
    }),
  } as any;
  return { app, hooks };
}

describe('requestLoggerPlugin', () => {
  it('registra os hooks onRequest e onSend', async () => {
    const { app, hooks } = setup();
    await requestLoggerPlugin(app);
    expect(hooks['onRequest']).toHaveLength(1);
    expect(hooks['onSend']).toHaveLength(1);
  });

  describe('onRequest', () => {
    it('loga com userId (sub) e query quando presentes', async () => {
      const { app, hooks } = setup();
      await requestLoggerPlugin(app);

      const log = { debug: jest.fn() };
      const request: any = {
        method: 'GET',
        url: '/x',
        query: { a: '1' },
        user: { sub: 'u1' },
        correlationId: 'c1',
        log,
      };

      await hooks['onRequest'][0](request);

      expect(log.debug).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1', query: { a: '1' }, correlationId: 'c1' }),
        'GET /x - New request',
      );
      expect(request.startTime).toBeDefined();
      expect(request.logUserId).toBe('u1');
    });

    it('usa user.id quando não há sub', async () => {
      const { app, hooks } = setup();
      await requestLoggerPlugin(app);

      const log = { debug: jest.fn() };
      const request: any = { method: 'GET', url: '/y', query: {}, user: { id: 'id-1' }, log };

      await hooks['onRequest'][0](request);

      expect(request.logUserId).toBe('id-1');
    });

    it('sem user e sem query loga userId e query indefinidos', async () => {
      const { app, hooks } = setup();
      await requestLoggerPlugin(app);

      const log = { debug: jest.fn() };
      const request: any = { method: 'GET', url: '/z', query: {}, log };

      await hooks['onRequest'][0](request);

      expect(log.debug).toHaveBeenCalledWith(
        expect.objectContaining({ userId: undefined, query: undefined }),
        'GET /z - New request',
      );
    });
  });

  describe('onSend', () => {
    it('loga info quando status < 400 e retorna o payload', async () => {
      const { app, hooks } = setup();
      await requestLoggerPlugin(app);

      const log = { info: jest.fn(), warn: jest.fn() };
      const request: any = { method: 'GET', url: '/x', log, startTime: Date.now(), logUserId: 'u1' };
      const reply: any = { statusCode: 200 };

      const result = await hooks['onSend'][0](request, reply, 'body');

      expect(result).toBe('body');
      expect(log.info).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 200, userId: 'u1' }),
        expect.stringContaining('Completed with status 200'),
      );
      expect(log.warn).not.toHaveBeenCalled();
    });

    it('loga warn quando status >= 400 e usa fallback de startTime/userId', async () => {
      const { app, hooks } = setup();
      await requestLoggerPlugin(app);

      const log = { info: jest.fn(), warn: jest.fn() };
      // sem startTime e sem logUserId: cai nos fallbacks (Date.now() e request.userId)
      const request: any = { method: 'POST', url: '/x', log, userId: 'fallback' };
      const reply: any = { statusCode: 500 };

      await hooks['onSend'][0](request, reply, 'p');

      expect(log.warn).toHaveBeenCalledWith(
        expect.objectContaining({ statusCode: 500, userId: 'fallback' }),
        expect.any(String),
      );
    });
  });
});
