import { logContextPlugin } from './log-context';

describe('logContextPlugin', () => {
  it('sets correlation id from repeated request headers', async () => {
    const hooks: Record<string, any> = {};
    await logContextPlugin({ addHook: (name: string, handler: any) => { hooks[name] = handler; } });
    const request: any = { headers: { 'x-correlation-id': ['corr-1'] } };
    const reply: any = { header: jest.fn() };

    await hooks.onRequest(request, reply);

    expect(request.correlationId).toBe('corr-1');
    expect(reply.header).toHaveBeenCalledWith('X-Correlation-ID', 'corr-1');
  });

  it('wraps route handlers with async log context', async () => {
    const hooks: Record<string, any> = {};
    await logContextPlugin({ addHook: (name: string, handler: any) => { hooks[name] = handler; } });
    const handler = jest.fn().mockResolvedValue('ok');
    const routeOptions: any = { handler };

    hooks.onRoute({ handler: undefined });
    hooks.onRoute(routeOptions);

    await expect(routeOptions.handler({ correlationId: 'corr-2', url: '/x' }, {})).resolves.toBe('ok');
    expect(handler).toHaveBeenCalled();
  });
});
