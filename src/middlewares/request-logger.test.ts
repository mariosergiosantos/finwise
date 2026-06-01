import { requestLoggerPlugin } from './request-logger';

describe('requestLoggerPlugin', () => {
  it('logs requests and failed responses', async () => {
    const hooks: Record<string, any> = {};
    await requestLoggerPlugin({ addHook: (name: string, handler: any) => { hooks[name] = handler; } } as any);
    const request: any = {
      method: 'POST',
      url: '/internal/notifications',
      correlationId: 'corr-1',
      log: {
        debug: jest.fn(),
        warn: jest.fn(),
        info: jest.fn(),
      },
    };
    const reply: any = { statusCode: 500 };

    await hooks.onRequest(request);
    const payload = await hooks.onSend(request, reply, '{"message":"error"}');

    expect(payload).toBe('{"message":"error"}');
    expect(request.log.debug).toHaveBeenCalled();
    expect(request.log.warn).toHaveBeenCalled();
    expect(request.log.info).not.toHaveBeenCalled();
  });
});
