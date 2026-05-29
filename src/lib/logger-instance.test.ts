import { setLogger, getLogger, getLogContext, createServiceLogger, asyncLocalStorage } from './logger-instance';
import { ContextualLogger } from './logger';

const fakePino = {
  child: jest.fn(() => ({ info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() })),
} as any;

describe('logger-instance', () => {
  it('getLogger lança quando não inicializado', () => {
    // garante estado não inicializado num módulo recém-carregado
    jest.isolateModules(() => {
      const mod = require('./logger-instance');
      expect(() => mod.getLogger()).toThrow('Logger not initialized');
    });
  });

  it('setLogger/getLogger define e retorna a instância', () => {
    setLogger(fakePino);
    expect(getLogger()).toBe(fakePino);
  });

  it('getLogContext gera correlationId quando não há store', () => {
    const ctx = getLogContext();
    expect(ctx.correlationId).toEqual(expect.any(String));
  });

  it('getLogContext retorna o store existente quando dentro de um run', () => {
    const stored = { correlationId: 'fixo', userId: 'u1' };
    asyncLocalStorage.run(stored, () => {
      expect(getLogContext()).toBe(stored);
    });
  });

  it('createServiceLogger retorna um ContextualLogger', () => {
    setLogger(fakePino);
    const logger = createServiceLogger('Mod');
    expect(logger).toBeInstanceOf(ContextualLogger);
  });
});
