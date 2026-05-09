import {
  setLogger,
  getLogger,
  getLogContext,
  runWithLogContext,
  runWithLogContextAsync,
  asyncLocalStorage,
} from './logger-instance';

const dummyLogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  child: jest.fn().mockReturnThis(),
} as any;

describe('logger-instance', () => {
  beforeEach(() => {
    setLogger(dummyLogger);
  });

  describe('setLogger / getLogger', () => {
    it('should return the logger after setLogger is called', () => {
      expect(getLogger()).toBe(dummyLogger);
    });

    it('should throw if getLogger is called before setLogger', () => {
      // Temporarily break the module state
      setLogger(null as any);
      expect(() => getLogger()).toThrow('Logger not initialized');
      setLogger(dummyLogger); // restore
    });
  });

  describe('getLogContext', () => {
    it('should return a new context with correlationId when no store exists', () => {
      const ctx = getLogContext();
      expect(ctx).toHaveProperty('correlationId');
      expect(typeof ctx.correlationId).toBe('string');
    });

    it('should return the existing context when inside an async storage run', () => {
      const existing = { correlationId: 'fixed-id', userId: 'user-99' };
      let captured: any;
      asyncLocalStorage.run(existing, () => {
        captured = getLogContext();
      });
      expect(captured).toEqual(existing);
    });
  });

  describe('runWithLogContext', () => {
    it('should run function inside a merged context', () => {
      let captured: any;
      runWithLogContext({ userId: 'user-1', route: '/test' }, () => {
        captured = asyncLocalStorage.getStore();
      });
      expect(captured?.userId).toBe('user-1');
      expect(captured?.route).toBe('/test');
      expect(captured?.correlationId).toBeDefined();
    });

    it('should merge with existing context when called nested', () => {
      let captured: any;
      const outer = { correlationId: 'outer-id', userId: 'outer-user' };
      asyncLocalStorage.run(outer, () => {
        runWithLogContext({ userId: 'inner-user' }, () => {
          captured = asyncLocalStorage.getStore();
        });
      });
      expect(captured?.correlationId).toBe('outer-id');
      expect(captured?.userId).toBe('inner-user');
    });

    it('should return the value from the callback', () => {
      const result = runWithLogContext({ operation: 'op1' }, () => 42);
      expect(result).toBe(42);
    });
  });

  describe('runWithLogContextAsync', () => {
    it('should run async function inside a merged context', async () => {
      let captured: any;
      await runWithLogContextAsync({ userId: 'async-user', operation: 'async-op' }, async () => {
        captured = asyncLocalStorage.getStore();
      });
      expect(captured?.userId).toBe('async-user');
      expect(captured?.operation).toBe('async-op');
    });

    it('should preserve correlationId from outer context in async run', async () => {
      let captured: any;
      const outer = { correlationId: 'corr-async-123' };
      await asyncLocalStorage.run(outer, async () => {
        await runWithLogContextAsync({ userId: 'u1' }, async () => {
          captured = asyncLocalStorage.getStore();
        });
      });
      expect(captured?.correlationId).toBe('corr-async-123');
      expect(captured?.userId).toBe('u1');
    });

    it('should return the resolved value from the async callback', async () => {
      const result = await runWithLogContextAsync({ route: '/foo' }, async () => 'ok');
      expect(result).toBe('ok');
    });
  });
});
