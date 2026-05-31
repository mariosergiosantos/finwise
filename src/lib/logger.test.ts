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

  it('enriches log records with correlation and user context', () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'billing');

    runWithLogContext(
      {
        correlationId: 'correlation-1',
        userId: 'user-1',
        operation: 'operation-1',
      },
      () => {
        logger.info('plain message');
        logger.debug({ step: 'object-debug' });
        logger.warn('plain warning');
        logger.warn({ planType: 'PRO' }, 'plan warning');
        logger.error(new Error('boom'));
        logger.error('plain error');
        logger.error({ code: 'ERR_BILLING' });
      },
    );

    expect(root.child).toHaveBeenCalledWith({ module: 'billing' });
    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        userId: 'user-1',
        operation: 'operation-1',
      }),
      'plain message',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        userId: 'user-1',
      }),
      'plain warning',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        userId: 'user-1',
        planType: 'PRO',
      }),
      'plan warning',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        err: expect.any(Error),
      }),
      'boom',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
      }),
      'plain error',
    );
    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-1',
        code: 'ERR_BILLING',
      }),
      '',
    );
  });

  it('tracks successful async and sync operations', async () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'billing');
    jest.spyOn(Date, 'now')
      .mockReturnValueOnce(0)
      .mockReturnValueOnce(1501)
      .mockReturnValueOnce(2000)
      .mockReturnValueOnce(2010)
      .mockReturnValueOnce(3000)
      .mockReturnValueOnce(3601);

    await runWithLogContext({ correlationId: 'correlation-op', userId: 'user-op' }, async () => {
      await expect(logger.operation('slow async op', async () => 'done')).resolves.toBe('done');
      expect(logger.operationSync('fast sync op', () => 42)).toBe(42);
      expect(logger.operationSync('slow sync op', () => 7)).toBe(7);
    });

    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'slow async op',
        duration: 1501,
        correlationId: 'correlation-op',
        userId: 'user-op',
      }),
      'slow async op completed successfully in 1501ms',
    );
    expect(child.debug).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'fast sync op',
        duration: 10,
      }),
      'fast sync op completed in 10ms',
    );
    expect(child.warn).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'slow sync op',
        duration: 601,
      }),
      'slow sync op completed in 601ms',
    );
  });

  it('logs failed operations and rethrows', async () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'billing');
    jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(25);
    const error = new Error('failed');

    await expect(
      runWithLogContext({ correlationId: 'correlation-fail' }, () => {
        return logger.operation('failing op', async () => {
          throw error;
        });
      }),
    ).rejects.toThrow('failed');

    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({
        err: error,
        operation: 'failing op',
        duration: 25,
        correlationId: 'correlation-fail',
      }),
      'failing op failed after 25ms',
    );
  });

  it('logs failed sync operations and rethrows', () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'billing');
    jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(30);
    const error = new Error('sync failed');

    expect(() => {
      runWithLogContext({ correlationId: 'correlation-sync-fail' }, () => {
        logger.operationSync('failing sync op', () => {
          throw error;
        });
      });
    }).toThrow('sync failed');

    expect(child.error).toHaveBeenCalledWith(
      expect.objectContaining({
        err: error,
        operation: 'failing sync op',
        duration: 30,
        correlationId: 'correlation-sync-fail',
      }),
      'failing sync op failed after 30ms',
    );
  });

  it('logs success and pending helper messages', () => {
    const { root, child } = makeLogger();
    const logger = new ContextualLogger(root as any, 'billing');

    runWithLogContext({ correlationId: 'correlation-helper' }, () => {
      logger.success('billing event', { userId: 'affected-user' });
      logger.pending('billing event');
    });

    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({
        correlationId: 'correlation-helper',
        userId: 'affected-user',
      }),
      'billing event succeeded',
    );
    expect(child.debug).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'correlation-helper' }),
      'billing event pending',
    );
  });

  it('creates a contextual logger through the factory helper', () => {
    const { root } = makeLogger();

    expect(createLogger(root as any, 'factory')).toBeInstanceOf(ContextualLogger);
  });
});
