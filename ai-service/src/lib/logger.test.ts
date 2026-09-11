import { ContextualLogger, createLogger } from './logger';
import { runWithLogContext } from './logger-instance';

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

describe('ContextualLogger', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enriches all log levels with correlation and user context', () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'ai');

    runWithLogContext({ correlationId: 'correlation-1', userId: 'user-1', operation: 'op-1' }, () => {
      logger.info('plain info');
      logger.debug({ step: 'parse-json' });
      logger.warn('plain warning');
      logger.warn({ provider: 'gemini' }, 'provider warning');
      logger.error(new Error('boom'));
      logger.error('plain error');
      logger.error({ code: 'AI_ERROR' });
    });

    expect(root.child).toHaveBeenCalledWith({ module: 'ai' });
    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1', userId: 'user-1', operation: 'op-1' }),
      'plain info',
    );
    expect(child.debug).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1', step: 'parse-json' }),
      '',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1' }),
      'plain warning',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1', provider: 'gemini' }),
      'provider warning',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1', err: expect.any(Error) }),
      'boom',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1' }),
      'plain error',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-1', code: 'AI_ERROR' }),
      '',
    );
  });

  it('tracks successful and failed operations', async () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'ai');
    jest.spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1501)
      .mockReturnValueOnce(2000)
      .mockReturnValueOnce(2010)
      .mockReturnValueOnce(3000)
      .mockReturnValueOnce(3601)
      .mockReturnValueOnce(4000)
      .mockReturnValueOnce(4025)
      .mockReturnValueOnce(5000)
      .mockReturnValueOnce(5010);

    await runWithLogContext({ correlationId: 'correlation-op', userId: 'user-op' }, async () => {
      await expect(logger.operation('slow async op', async () => 'done')).resolves.toBe('done');
      expect(logger.operationSync('fast sync op', () => 42)).toBe(42);
      expect(logger.operationSync('slow sync op', () => 7)).toBe(7);
      await expect(logger.operation('failing op', async () => {
        throw new Error('failed');
      })).rejects.toThrow('failed');
      await expect(logger.operation('fast async op', async () => 'ok')).resolves.toBe('ok');
    });

    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'slow async op', duration: 1501, correlationId: 'correlation-op' }),
      'slow async op completed successfully in 1501ms',
    );
    expect(child.debug).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'fast sync op', duration: 10 }),
      'fast sync op completed in 10ms',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'slow sync op', duration: 601 }),
      'slow sync op completed in 601ms',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'failing op', duration: 25 }),
      'failing op failed after 25ms',
    );
    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({ operation: 'fast async op', duration: 10 }),
      'fast async op completed successfully in 10ms',
    );
  });

  it('logs failed sync operations and helper messages', () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'ai');
    jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(30);
    const error = new Error('sync failed');

    expect(() => {
      runWithLogContext({ correlationId: 'correlation-sync-fail' }, () => {
        logger.operationSync('failing sync op', () => {
          throw error;
        });
      });
    }).toThrow('sync failed');

    runWithLogContext({ correlationId: 'correlation-helper' }, () => {
      logger.success('ai event', { userId: 'affected-user' });
      logger.pending('ai event');
    });

    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({ err: error, operation: 'failing sync op', duration: 30 }),
      'failing sync op failed after 30ms',
    );
    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-helper', userId: 'affected-user' }),
      'ai event succeeded',
    );
    expect(child.debug).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-helper' }),
      'ai event pending',
    );
  });

  it('creates a contextual logger through the factory helper', () => {
    const { root } = makeLogger();

    expect(createLogger(root as any, 'factory')).toBeInstanceOf(ContextualLogger);
  });
});
