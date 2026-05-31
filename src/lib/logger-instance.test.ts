import {
  createServiceLogger,
  getLogger,
  getLogContext,
  runWithLogContext,
  runWithLogContextAsync,
  setLogger,
} from './logger-instance';

function makeLogger() {
  const child = {
    child: jest.fn(),
    trace: jest.fn(),
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    fatal: jest.fn(),
  };
  child.child.mockReturnValue(child);

  const root = {
    ...child,
    child: jest.fn().mockReturnValue(child),
  };

  return { root, child };
}

describe('logger-instance', () => {
  it('throws when the base logger is requested before registration', () => {
    jest.isolateModules(() => {
      const { getLogger: getFreshLogger } = require('./logger-instance');

      expect(() => getFreshLogger()).toThrow('Logger not initialized. Call setLogger first.');
    });
  });

  it('returns a generated context when no async context exists', () => {
    expect(getLogContext().correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('runs sync and async code with merged log context', async () => {
    runWithLogContext({ correlationId: 'correlation-1', userId: 'user-1', route: '/ai' }, () => {
      expect(getLogContext()).toEqual({
        correlationId: 'correlation-1',
        userId: 'user-1',
        route: '/ai',
        operation: undefined,
      });

      runWithLogContext({ operation: 'inner' }, () => {
        expect(getLogContext().operation).toBe('inner');
        expect(getLogContext().correlationId).toBe('correlation-1');
      });
    });

    await runWithLogContextAsync({ correlationId: 'correlation-2', userId: 'user-2' }, async () => {
      await Promise.resolve();
      expect(getLogContext().correlationId).toBe('correlation-2');
      expect(getLogContext().userId).toBe('user-2');
    });
  });

  it('creates service loggers from the registered base logger', () => {
    const { root, child } = makeLogger();
    setLogger(root as any);

    expect(getLogger()).toBe(root);

    const logger = createServiceLogger('ai-module');
    logger.info('created');

    expect(root.child).toHaveBeenCalledWith({ module: 'ai-module' });
    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: expect.any(String) }),
      'created',
    );
  });
});
