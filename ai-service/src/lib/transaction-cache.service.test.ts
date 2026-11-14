jest.mock('./prisma', () => ({
  prisma: {
    transactionCache: {
      findUnique: jest.fn(),
      update: jest.fn(),
      findMany: jest.fn(),
      updateMany: jest.fn(),
      upsert: jest.fn(),
      count: jest.fn(),
      groupBy: jest.fn(),
      deleteMany: jest.fn(),
    },
  },
}));

import { prisma } from './prisma';
import { TransactionCacheService } from './transaction-cache.service';

const service = new TransactionCacheService();

beforeEach(() => jest.resetAllMocks());

describe('generateHash', () => {
  it('gera sha256 estável para a mesma chave e tipo', () => {
    const a = service.generateHash('padaria', 'expense');
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(service.generateHash('padaria', 'expense')).toBe(a);
  });

  it('separa receita de despesa para o mesmo estabelecimento', () => {
    expect(service.generateHash('loja x', 'income')).not.toBe(service.generateHash('loja x', 'expense'));
  });

  it('tipo é opcional', () => {
    expect(service.generateHash('padaria')).toBe(service.generateHash('padaria', ''));
  });
});

const USER_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe('getExact', () => {
  it('busca escopada por userId (compound key userId_transactionHash)', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValue({ id: 'c1' });
    (prisma.transactionCache.update as jest.Mock).mockResolvedValue({});
    const result = await service.getExact('hash', USER_A);
    expect(prisma.transactionCache.findUnique).toHaveBeenCalledWith({
      where: { userId_transactionHash: { userId: USER_A, transactionHash: 'hash' } },
    });
    expect(result).toEqual({ id: 'c1' });
    expect(prisma.transactionCache.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { lastUsedAt: expect.any(Date) } });
  });

  it('não retorna a entrada de outro usuário — cada userId consulta sua própria chave composta', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValue(null);
    const result = await service.getExact('hash', USER_B);
    expect(prisma.transactionCache.findUnique).toHaveBeenCalledWith({
      where: { userId_transactionHash: { userId: USER_B, transactionHash: 'hash' } },
    });
    expect(result).toBeNull();
    expect(prisma.transactionCache.update).not.toHaveBeenCalled();
  });

  it('retorna null quando não encontrado sem atualizar', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.getExact('hash', USER_A)).toBeNull();
    expect(prisma.transactionCache.update).not.toHaveBeenCalled();
  });
});

describe('getMany', () => {
  it('não consulta o banco sem hashes', async () => {
    expect((await service.getMany(USER_A, [])).size).toBe(0);
    expect(prisma.transactionCache.findMany).not.toHaveBeenCalled();
  });

  it('busca o lote em uma consulta escopada por userId e indexa por hash', async () => {
    (prisma.transactionCache.findMany as jest.Mock).mockResolvedValue([
      { id: 'c1', transactionHash: 'h1' },
      { id: 'c2', transactionHash: 'h2' },
    ]);
    (prisma.transactionCache.updateMany as jest.Mock).mockResolvedValue({ count: 2 });

    const result = await service.getMany(USER_A, ['h1', 'h2', 'h3']);

    expect(prisma.transactionCache.findMany).toHaveBeenCalledWith({
      where: { userId: USER_A, transactionHash: { in: ['h1', 'h2', 'h3'] } },
    });
    expect([...result.keys()]).toEqual(['h1', 'h2']);
    expect(prisma.transactionCache.updateMany).toHaveBeenCalledWith({
      where: { id: { in: ['c1', 'c2'] } },
      data: { lastUsedAt: expect.any(Date) },
    });
  });

  it('não atualiza lastUsedAt quando nada casou', async () => {
    (prisma.transactionCache.findMany as jest.Mock).mockResolvedValue([]);
    expect((await service.getMany(USER_A, ['h1'])).size).toBe(0);
    expect(prisma.transactionCache.updateMany).not.toHaveBeenCalled();
  });
});

describe('saveMany', () => {
  it('grava só entradas com confiança suficiente', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({});
    const saved = await service.saveMany(USER_A, [
      { hash: 'h1', description: 'padaria', category: 'Alimentação', subCategory: 'Café/Padaria', confidence: 0.9 },
      { hash: 'h2', description: 'xyz', category: 'Outros', subCategory: undefined, confidence: 0.4 },
    ]);

    expect(saved).toBe(1);
    expect(prisma.transactionCache.upsert).toHaveBeenCalledTimes(1);
  });
});

describe('save', () => {
  it('faz upsert truncando campos longos e gravando userId', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({ id: 'c1' });
    await service.save('hash', 'desc', 'Alimentação', 'Mercado', 0.9, USER_A);
    const args = (prisma.transactionCache.upsert as jest.Mock).mock.calls[0][0];
    expect(args.where).toEqual({ userId_transactionHash: { userId: USER_A, transactionHash: 'hash' } });
    expect(args.create.userId).toBe(USER_A);
    expect(args.create.category).toBe('Alimentação');
    expect(args.update.confidence).toBe(0.9);
  });

  it('aceita subCategory undefined', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({});
    await service.save('hash', 'desc', 'Cat', undefined, 0.5, USER_A);
    expect((prisma.transactionCache.upsert as jest.Mock).mock.calls[0][0].create.subCategory).toBeUndefined();
  });

  it('grava chaves compostas distintas para o mesmo hash de usuários diferentes', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({});
    await service.save('hash-comum', 'desc', 'Cat', 'Sub', 0.8, USER_A);
    await service.save('hash-comum', 'desc', 'Cat', 'Sub', 0.8, USER_B);

    const calls = (prisma.transactionCache.upsert as jest.Mock).mock.calls;
    expect(calls[0][0].where).toEqual({ userId_transactionHash: { userId: USER_A, transactionHash: 'hash-comum' } });
    expect(calls[1][0].where).toEqual({ userId_transactionHash: { userId: USER_B, transactionHash: 'hash-comum' } });
  });
});

describe('getStats', () => {
  it('retorna total e top categorias mapeadas', async () => {
    (prisma.transactionCache.count as jest.Mock).mockResolvedValue(42);
    (prisma.transactionCache.groupBy as jest.Mock).mockResolvedValue([
      { category: 'Alimentação', _count: { category: 10 } },
    ]);
    const result = await service.getStats();
    expect(result).toEqual({ totalCached: 42, topCategories: [{ category: 'Alimentação', count: 10 }] });
  });
});

describe('cleanup', () => {
  it('remove entradas antigas e retorna a contagem', async () => {
    (prisma.transactionCache.deleteMany as jest.Mock).mockResolvedValue({ count: 7 });
    const result = await service.cleanup(90);
    expect(result).toBe(7);
    expect(prisma.transactionCache.deleteMany).toHaveBeenCalledWith({ where: { lastUsedAt: { lt: expect.any(Date) } } });
  });
});
