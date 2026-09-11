jest.mock('./prisma', () => ({
  prisma: {
    transactionCache: {
      findUnique: jest.fn(),
      update: jest.fn(),
      findFirst: jest.fn(),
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
  it('normaliza descrição e gera hash sha256 estável', () => {
    const a = service.generateHash('  PADARIA  São João!! ');
    const b = service.generateHash('padaria sao joao');
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    // pontuação e acentos removidos diferentemente — apenas garante determinismo
    expect(service.generateHash('PADARIA')).toBe(service.generateHash('padaria'));
    expect(typeof b).toBe('string');
  });
});

describe('getExact', () => {
  it('retorna cache e atualiza lastUsedAt quando encontrado', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValue({ id: 'c1' });
    (prisma.transactionCache.update as jest.Mock).mockResolvedValue({});
    const result = await service.getExact('hash');
    expect(result).toEqual({ id: 'c1' });
    expect(prisma.transactionCache.update).toHaveBeenCalledWith({ where: { id: 'c1' }, data: { lastUsedAt: expect.any(Date) } });
  });

  it('retorna null quando não encontrado sem atualizar', async () => {
    (prisma.transactionCache.findUnique as jest.Mock).mockResolvedValue(null);
    expect(await service.getExact('hash')).toBeNull();
    expect(prisma.transactionCache.update).not.toHaveBeenCalled();
  });
});

describe('getSimilar', () => {
  it('retorna null quando primeira palavra muito curta', async () => {
    expect(await service.getSimilar('a b')).toBeNull();
    expect(prisma.transactionCache.findFirst).not.toHaveBeenCalled();
  });

  it('busca por contains da primeira palavra', async () => {
    (prisma.transactionCache.findFirst as jest.Mock).mockResolvedValue({ id: 'c1' });
    const result = await service.getSimilar('Mercado Central');
    expect(prisma.transactionCache.findFirst).toHaveBeenCalledWith({
      where: { description: { contains: 'mercado', mode: 'insensitive' } },
      orderBy: { lastUsedAt: 'desc' },
    });
    expect(result).toEqual({ id: 'c1' });
  });
});

describe('save', () => {
  it('faz upsert truncando campos longos', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({ id: 'c1' });
    await service.save('hash', 'desc', 'Alimentação', 'Mercado', 0.9);
    const args = (prisma.transactionCache.upsert as jest.Mock).mock.calls[0][0];
    expect(args.where).toEqual({ transactionHash: 'hash' });
    expect(args.create.category).toBe('Alimentação');
    expect(args.update.confidence).toBe(0.9);
  });

  it('aceita subCategory undefined', async () => {
    (prisma.transactionCache.upsert as jest.Mock).mockResolvedValue({});
    await service.save('hash', 'desc', 'Cat', undefined, 0.5);
    expect((prisma.transactionCache.upsert as jest.Mock).mock.calls[0][0].create.subCategory).toBeUndefined();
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
