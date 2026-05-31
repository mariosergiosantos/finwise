import {
  setLogger,
  getLogger,
  getLogContext,
  createServiceLogger,
  asyncLocalStorage,
  runWithLogContext,
  runWithLogContextAsync,
} from './logger-instance';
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

  it('runWithLogContext mescla contexto atual e sobrescreve campos informados', () => {
    const stored = { correlationId: 'fixo', userId: 'u1', route: '/old' };
    let captured: any;

    asyncLocalStorage.run(stored, () => {
      runWithLogContext({ userId: 'u2', operation: 'op' }, () => {
        captured = getLogContext();
      });
    });

    expect(captured).toEqual({
      correlationId: 'fixo',
      userId: 'u2',
      route: '/old',
      operation: 'op',
    });
  });

  it('runWithLogContext usa campos informados mesmo sem contexto externo', () => {
    const result = runWithLogContext({
      correlationId: 'novo',
      userId: 'u3',
      route: '/new',
      operation: 'op-new',
    }, () => getLogContext());

    expect(result).toEqual({
      correlationId: 'novo',
      userId: 'u3',
      route: '/new',
      operation: 'op-new',
    });
  });

  it('runWithLogContextAsync preserva contexto durante operacoes async', async () => {
    let captured: any;

    await runWithLogContextAsync({ correlationId: 'async-id', userId: 'u1' }, async () => {
      await Promise.resolve();
      captured = getLogContext();
    });

    expect(captured).toEqual(expect.objectContaining({ correlationId: 'async-id', userId: 'u1' }));
  });

  it('createServiceLogger retorna um ContextualLogger', () => {
    setLogger(fakePino);
    const logger = createServiceLogger('Mod');
    expect(logger).toBeInstanceOf(ContextualLogger);
  });

  it('createServiceLogger funciona com logger silencioso quando setLogger ainda nao foi chamado', () => {
    jest.isolateModules(() => {
      const mod = require('./logger-instance');
      expect(() => mod.createServiceLogger('Mod')).not.toThrow();
    });
  });
});
