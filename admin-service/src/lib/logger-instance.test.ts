import type { FastifyBaseLogger } from 'fastify';
import {
  setLogger,
  getLogger,
  getLogContext,
  runWithLogContext,
  runWithLogContextAsync,
  createServiceLogger,
  asyncLocalStorage,
} from './logger-instance';
import { ContextualLogger } from './logger';

const dummyLogger = {
  debug: jest.fn(),
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  child: jest.fn().mockReturnThis(),
} as unknown as FastifyBaseLogger;

describe('logger-instance', () => {
  beforeEach(() => {
    setLogger(dummyLogger);
  });

  describe('setLogger / getLogger', () => {
    it('retorna o logger após setLogger', () => {
      expect(getLogger()).toBe(dummyLogger);
    });

    it('lança se getLogger for chamado sem inicializar', () => {
      setLogger(null as any);
      expect(() => getLogger()).toThrow('Logger not initialized');
      setLogger(dummyLogger);
    });
  });

  describe('getLogContext', () => {
    it('cria um contexto novo com correlationId quando não há store', () => {
      const ctx = getLogContext();
      expect(typeof ctx.correlationId).toBe('string');
    });

    it('retorna o contexto existente dentro de um run', () => {
      const existing = { correlationId: 'fixed-id', userId: 'user-99' };
      let captured: any;
      asyncLocalStorage.run(existing, () => {
        captured = getLogContext();
      });
      expect(captured).toEqual(existing);
    });
  });

  describe('runWithLogContext', () => {
    it('roda dentro de um contexto mesclado', () => {
      let captured: any;
      runWithLogContext({ userId: 'user-1', route: '/test' }, () => {
        captured = asyncLocalStorage.getStore();
      });
      expect(captured?.userId).toBe('user-1');
      expect(captured?.route).toBe('/test');
      expect(captured?.correlationId).toBeDefined();
    });

    it('mescla com o contexto existente quando aninhado', () => {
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

    it('retorna o valor do callback', () => {
      expect(runWithLogContext({ operation: 'op1' }, () => 42)).toBe(42);
    });
  });

  describe('runWithLogContextAsync', () => {
    it('roda função async em contexto mesclado', async () => {
      let captured: any;
      await runWithLogContextAsync({ userId: 'async-user', operation: 'async-op' }, async () => {
        captured = asyncLocalStorage.getStore();
      });
      expect(captured?.userId).toBe('async-user');
      expect(captured?.operation).toBe('async-op');
    });

    it('preserva o correlationId do contexto externo', async () => {
      let captured: any;
      await asyncLocalStorage.run({ correlationId: 'corr-async-123' }, async () => {
        await runWithLogContextAsync({ userId: 'u1' }, async () => {
          captured = asyncLocalStorage.getStore();
        });
      });
      expect(captured?.correlationId).toBe('corr-async-123');
      expect(captured?.userId).toBe('u1');
    });
  });

  describe('createServiceLogger', () => {
    it('cria um ContextualLogger', () => {
      expect(createServiceLogger('mod')).toBeInstanceOf(ContextualLogger);
    });
  });
});
