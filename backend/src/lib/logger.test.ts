import { ContextualLogger, createLogger } from './logger';
import { setLogger } from './logger-instance';

const mockPino = {
  child: jest.fn().mockReturnThis(),
  info: jest.fn(),
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as any;

describe('ContextualLogger', () => {
  let logger: ContextualLogger;

  beforeAll(() => {
    setLogger(mockPino);
  });

  beforeEach(() => {
    jest.clearAllMocks();
    logger = new ContextualLogger(mockPino, 'TestModule');
  });

  describe('info', () => {
    it('should log when called with a string', () => {
      logger.info('message only');
      expect(mockPino.info).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: expect.any(String) }),
        'message only'
      );
    });

    it('should log when called with object and message', () => {
      logger.info({ userId: 'u1' }, 'with context');
      expect(mockPino.info).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1' }),
        'with context'
      );
    });

    it('should use empty string as message when none given', () => {
      logger.info({ key: 'val' });
      expect(mockPino.info).toHaveBeenCalledWith(expect.any(Object), '');
    });
  });

  describe('debug', () => {
    it('should log when called with a string', () => {
      logger.debug('debug message');
      expect(mockPino.debug).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: expect.any(String) }),
        'debug message'
      );
    });

    it('should log when called with object and message', () => {
      logger.debug({ detail: 'x' }, 'debug obj');
      expect(mockPino.debug).toHaveBeenCalledWith(
        expect.objectContaining({ detail: 'x' }),
        'debug obj'
      );
    });
  });

  describe('warn', () => {
    it('should log when called with a string', () => {
      logger.warn('warn message');
      expect(mockPino.warn).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: expect.any(String) }),
        'warn message'
      );
    });

    it('should log when called with object and message', () => {
      logger.warn({ code: 42 }, 'warn obj');
      expect(mockPino.warn).toHaveBeenCalledWith(
        expect.objectContaining({ code: 42 }),
        'warn obj'
      );
    });
  });

  describe('error', () => {
    it('should log Error instance with stack trace', () => {
      const err = new Error('boom');
      logger.error(err);
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ err }),
        'boom'
      );
    });

    it('should log Error instance with custom message', () => {
      const err = new Error('original');
      logger.error(err, 'custom msg');
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ err }),
        'custom msg'
      );
    });

    it('should log when called with a string', () => {
      logger.error('error string');
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ correlationId: expect.any(String) }),
        'error string'
      );
    });

    it('should log when called with object and message', () => {
      logger.error({ code: 500 }, 'error obj');
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ code: 500 }),
        'error obj'
      );
    });
  });

  describe('operation (async)', () => {
    it('should log start, run fn, and log completion', async () => {
      const result = await logger.operation('test-op', async () => 42);
      expect(result).toBe(42);
      expect(mockPino.debug).toHaveBeenCalledWith(
        expect.any(Object), expect.stringContaining('Starting: test-op')
      );
      expect(mockPino.info).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'test-op' }),
        expect.stringContaining('completed successfully')
      );
    });

    it('should log error and rethrow when fn throws', async () => {
      const boom = new Error('async fail');
      await expect(logger.operation('fail-op', async () => { throw boom; })).rejects.toThrow('async fail');
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'fail-op' }),
        expect.stringContaining('failed after')
      );
    });

    it('should use warn level when operation takes longer than 1000ms', async () => {
      jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(1500);
      await logger.operation('slow-op', async () => 'done');
      expect(mockPino.warn).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'slow-op', duration: 1500 }),
        expect.any(String)
      );
      jest.restoreAllMocks();
    });
  });

  describe('operationSync', () => {
    it('should log start, run fn, and log completion', () => {
      const result = logger.operationSync('sync-op', () => 'value');
      expect(result).toBe('value');
      expect(mockPino.debug).toHaveBeenCalledWith(
        expect.any(Object), expect.stringContaining('Starting: sync-op')
      );
    });

    it('should log error and rethrow when fn throws', () => {
      expect(() => logger.operationSync('sync-fail', () => { throw new Error('sync fail'); })).toThrow('sync fail');
      expect(mockPino.error).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'sync-fail' }),
        expect.stringContaining('failed after')
      );
    });

    it('should use warn level when operation takes longer than 500ms', () => {
      jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(600);
      logger.operationSync('slow-sync', () => 'done');
      expect(mockPino.warn).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'slow-sync' }),
        expect.any(String)
      );
      jest.restoreAllMocks();
    });
  });

  describe('success and pending', () => {
    it('should call info with success action', () => {
      logger.success('User created', { userId: 'u1' });
      expect(mockPino.info).toHaveBeenCalledWith(
        expect.objectContaining({ userId: 'u1' }),
        expect.stringContaining('User created')
      );
    });

    it('should call debug with pending action', () => {
      logger.pending('Processing...', { step: 1 });
      expect(mockPino.debug).toHaveBeenCalledWith(
        expect.objectContaining({ step: 1 }),
        expect.stringContaining('Processing...')
      );
    });
  });

  describe('createLogger factory', () => {
    it('should return a ContextualLogger instance', () => {
      const instance = createLogger(mockPino, 'Factory');
      expect(instance).toBeInstanceOf(ContextualLogger);
    });
  });
});
