jest.mock('./logger-instance', () => ({
  getLogContext: jest.fn(() => ({ correlationId: 'cid', userId: 'u1', operation: 'op' })),
}));

import { ContextualLogger } from './logger';

const child = { info: jest.fn(), debug: jest.fn(), warn: jest.fn(), error: jest.fn() };
const pinoLogger = { child: jest.fn(() => child) } as any;

let log: ContextualLogger;

beforeEach(() => {
  jest.clearAllMocks();
  log = new ContextualLogger(pinoLogger, 'Mod');
});

describe('ContextualLogger', () => {
  it('cria child logger com o módulo', () => {
    expect(pinoLogger.child).toHaveBeenCalledWith({ module: 'Mod' });
  });

  it('info aceita string e objeto (com e sem message)', () => {
    log.info('mensagem');
    expect(child.info).toHaveBeenCalledWith(expect.objectContaining({ correlationId: 'cid' }), 'mensagem');
    log.info({ a: 1 }, 'msg');
    expect(child.info).toHaveBeenLastCalledWith(expect.objectContaining({ a: 1 }), 'msg');
    log.info({ a: 2 });
    expect(child.info).toHaveBeenLastCalledWith(expect.objectContaining({ a: 2 }), '');
  });

  it('debug aceita string e objeto', () => {
    log.debug('d');
    expect(child.debug).toHaveBeenCalledWith(expect.any(Object), 'd');
    log.debug({ b: 2 });
    expect(child.debug).toHaveBeenLastCalledWith(expect.objectContaining({ b: 2 }), '');
  });

  it('warn aceita string e objeto (com e sem message)', () => {
    log.warn('w');
    expect(child.warn).toHaveBeenCalledWith(expect.any(Object), 'w');
    log.warn({ c: 3 }, 'msg');
    expect(child.warn).toHaveBeenLastCalledWith(expect.objectContaining({ c: 3 }), 'msg');
    log.warn({ c: 4 });
    expect(child.warn).toHaveBeenLastCalledWith(expect.objectContaining({ c: 4 }), '');
  });

  it('error aceita Error, string e objeto (com e sem message)', () => {
    const err = new Error('boom');
    log.error(err);
    expect(child.error).toHaveBeenCalledWith(expect.objectContaining({ err }), 'boom');
    const errNoMsg = new Error('');
    log.error(errNoMsg);
    expect(child.error).toHaveBeenLastCalledWith(expect.objectContaining({ err: errNoMsg }), '');
    log.error('e');
    expect(child.error).toHaveBeenLastCalledWith(expect.any(Object), 'e');
    log.error({ d: 4 }, 'msg');
    expect(child.error).toHaveBeenLastCalledWith(expect.objectContaining({ d: 4 }), 'msg');
    log.error({ d: 5 });
    expect(child.error).toHaveBeenLastCalledWith(expect.objectContaining({ d: 5 }), '');
  });

  describe('operation', () => {
    it('executa fn, loga sucesso e retorna resultado', async () => {
      const result = await log.operation('task', async () => 42);
      expect(result).toBe(42);
      expect(child.info).toHaveBeenCalledWith(expect.objectContaining({ operation: 'task' }), expect.stringContaining('completed'));
    });

    it('loga erro e relança quando fn falha', async () => {
      await expect(log.operation('task', async () => { throw new Error('fail'); })).rejects.toThrow('fail');
      expect(child.error).toHaveBeenCalled();
    });
  });
});
