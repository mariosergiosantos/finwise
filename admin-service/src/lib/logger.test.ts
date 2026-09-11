import type { FastifyBaseLogger } from 'fastify';
import { ContextualLogger, createLogger } from './logger';
import { asyncLocalStorage } from './logger-instance';

function makeMockLogger() {
  const child = {
    info: jest.fn(),
    debug: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  };
  const base = { child: jest.fn().mockReturnValue(child) } as unknown as FastifyBaseLogger;
  return { base, child };
}

describe('ContextualLogger', () => {
  afterEach(() => jest.restoreAllMocks());

  it('enriquece logs com correlationId e userId do contexto', () => {
    const { base, child } = makeMockLogger();
    const logger = new ContextualLogger(base, 'test-module');

    asyncLocalStorage.run({ correlationId: 'c-1', userId: 'u-1' }, () => {
      logger.info({ foo: 'bar' }, 'mensagem');
    });

    expect(child.info).toHaveBeenCalledWith(
      expect.objectContaining({ correlationId: 'c-1', userId: 'u-1', foo: 'bar' }),
      'mensagem',
    );
  });

  it('aceita string direta em info/debug/warn', () => {
    const { base, child } = makeMockLogger();
    const logger = new ContextualLogger(base, 'm');

    logger.info('msg-info');
    logger.debug('msg-debug');
    logger.warn('msg-warn');

    expect(child.info).toHaveBeenCalledWith(expect.any(Object), 'msg-info');
    expect(child.debug).toHaveBeenCalledWith(expect.any(Object), 'msg-debug');
    expect(child.warn).toHaveBeenCalledWith(expect.any(Object), 'msg-warn');
  });

  it('aceita objeto em debug/warn', () => {
    const { base, child } = makeMockLogger();
    const logger = new ContextualLogger(base, 'm');

    logger.debug({ a: 1 }, 'd');
    logger.warn({ b: 2 }, 'w');

    expect(child.debug).toHaveBeenCalledWith(expect.objectContaining({ a: 1 }), 'd');
    expect(child.warn).toHaveBeenCalledWith(expect.objectContaining({ b: 2 }), 'w');
  });

  it('error trata Error, string e objeto', () => {
    const { base, child } = makeMockLogger();
    const logger = new ContextualLogger(base, 'm');
    const e = new Error('boom');

    logger.error(e);
    logger.error('erro-str');
    logger.error({ code: 500 }, 'erro-obj');

    expect(child.error).toHaveBeenNthCalledWith(1, expect.objectContaining({ err: e }), 'boom');
    expect(child.error).toHaveBeenNthCalledWith(2, expect.any(Object), 'erro-str');
    expect(child.error).toHaveBeenNthCalledWith(3, expect.objectContaining({ code: 500 }), 'erro-obj');
  });

  it('success loga com prefixo ✓', () => {
    const { base, child } = makeMockLogger();
    const logger = new ContextualLogger(base, 'm');

    logger.success('feito', { x: 1 });

    expect(child.info).toHaveBeenCalledWith(expect.objectContaining({ x: 1 }), '✓ feito');
  });

  describe('operation', () => {
    it('loga info quando rápido (<=1000ms) e retorna o resultado', async () => {
      const { base, child } = makeMockLogger();
      const logger = new ContextualLogger(base, 'm');
      jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(500);

      const result = await logger.operation('op', async () => 'res');

      expect(result).toBe('res');
      expect(child.info).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'op', duration: 500 }),
        expect.stringContaining('completed successfully'),
      );
    });

    it('loga warn quando lento (>1000ms)', async () => {
      const { base, child } = makeMockLogger();
      const logger = new ContextualLogger(base, 'm');
      jest.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(2000);

      await logger.operation('slow', async () => 1);

      expect(child.warn).toHaveBeenCalledWith(
        expect.objectContaining({ operation: 'slow', duration: 2000 }),
        expect.any(String),
      );
    });

    it('loga error e relança quando a função falha', async () => {
      const { base, child } = makeMockLogger();
      const logger = new ContextualLogger(base, 'm');
      const err = new Error('fail');

      await expect(
        logger.operation('op', async () => {
          throw err;
        }),
      ).rejects.toThrow('fail');

      expect(child.error).toHaveBeenCalled();
    });
  });

  it('createLogger cria uma instância de ContextualLogger', () => {
    const { base } = makeMockLogger();
    expect(createLogger(base, 'x')).toBeInstanceOf(ContextualLogger);
  });
});
