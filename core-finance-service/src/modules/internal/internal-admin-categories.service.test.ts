jest.mock('../../lib/prisma', () => ({
  prisma: {
    category: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    transaction: {
      count: jest.fn(),
    },
  },
}));

import { prisma } from '../../lib/prisma';
import { SystemCategoryService } from './internal-admin-categories.service';

const service = new SystemCategoryService();

const makeCategory = (overrides: Record<string, unknown> = {}) => ({
  id: 'cat-1',
  name: 'Alimentação',
  parentId: null,
  userId: null,
  ruleType: 'ESSENTIAL' as const,
  transactionType: 'expense' as const,
  isSystem: true,
  icon: '🍔',
  color: '#ff0000',
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('SystemCategoryService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('listSystemCategories', () => {
    it('retorna arvore de categorias do sistema com filhos agrupados', async () => {
      const parent = makeCategory({ id: 'parent-1', parentId: null });
      const child = makeCategory({ id: 'child-1', name: 'Fast Food', parentId: 'parent-1' });

      (prisma.category.findMany as jest.Mock).mockResolvedValue([parent, child]);

      const result = await service.listSystemCategories();

      expect(prisma.category.findMany).toHaveBeenCalledWith({
        where: { isSystem: true },
        orderBy: { name: 'asc' },
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe('parent-1');
      expect(result[0].children).toHaveLength(1);
      expect(result[0].children[0].id).toBe('child-1');
    });

    it('retorna lista vazia quando nao ha categorias do sistema', async () => {
      (prisma.category.findMany as jest.Mock).mockResolvedValue([]);

      const result = await service.listSystemCategories();

      expect(result).toEqual([]);
    });
  });

  describe('getSystemCategory', () => {
    it('retorna a categoria quando encontrada', async () => {
      const category = makeCategory({ children: [] });
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(category);

      const result = await service.getSystemCategory('cat-1');

      expect(prisma.category.findFirst).toHaveBeenCalledWith({
        where: { id: 'cat-1', isSystem: true },
        include: { children: true },
      });
      expect(result).toEqual(category);
    });

    it('lanca erro 404 quando categoria nao encontrada', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.getSystemCategory('missing-id')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Categoria do sistema não encontrada',
      });
    });
  });

  describe('createSystemCategory', () => {
    it('cria categoria com isSystem=true e userId=null', async () => {
      const created = makeCategory();
      (prisma.category.create as jest.Mock).mockResolvedValue(created);

      const input = {
        name: 'Alimentação',
        parentId: undefined,
        ruleType: 'ESSENTIAL' as const,
        transactionType: 'expense' as const,
        icon: '🍔',
        color: '#ff0000',
      };

      const result = await service.createSystemCategory(input);

      expect(prisma.category.create).toHaveBeenCalledWith({
        data: {
          name: 'Alimentação',
          parentId: null,
          ruleType: 'ESSENTIAL',
          transactionType: 'expense',
          icon: '🍔',
          color: '#ff0000',
          userId: null,
          isSystem: true,
        },
      });
      expect(result).toEqual(created);
    });

    it('cria categoria com campos opcionais como null quando ausentes', async () => {
      const created = makeCategory({ ruleType: null, transactionType: null, icon: null, color: null });
      (prisma.category.create as jest.Mock).mockResolvedValue(created);

      await service.createSystemCategory({ name: 'Simples' });

      expect(prisma.category.create).toHaveBeenCalledWith({
        data: {
          name: 'Simples',
          parentId: null,
          ruleType: null,
          transactionType: null,
          icon: null,
          color: null,
          userId: null,
          isSystem: true,
        },
      });
    });
  });

  describe('updateSystemCategory', () => {
    it('atualiza somente os campos fornecidos', async () => {
      const existing = makeCategory();
      const updated = makeCategory({ name: 'Comida' });
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.category.update as jest.Mock).mockResolvedValue(updated);

      const result = await service.updateSystemCategory('cat-1', { name: 'Comida' });

      expect(prisma.category.findFirst).toHaveBeenCalledWith({ where: { id: 'cat-1', isSystem: true } });
      expect(prisma.category.update).toHaveBeenCalledWith({
        where: { id: 'cat-1' },
        data: { name: 'Comida' },
      });
      expect(result).toEqual(updated);
    });

    it('lanca erro 404 quando categoria nao encontrada para atualizar', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.updateSystemCategory('missing-id', { name: 'Novo' })).rejects.toMatchObject({
        statusCode: 404,
        message: 'Categoria do sistema não encontrada',
      });

      expect(prisma.category.update).not.toHaveBeenCalled();
    });
  });

  describe('deleteSystemCategory', () => {
    it('deleta categoria quando nao esta em uso e nao possui filhos', async () => {
      const existing = makeCategory();
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.delete as jest.Mock).mockResolvedValue(existing);

      await service.deleteSystemCategory('cat-1');

      expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'cat-1' } });
    });

    it('lanca erro 404 quando categoria nao encontrada para deletar', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.deleteSystemCategory('missing-id')).rejects.toMatchObject({
        statusCode: 404,
        message: 'Categoria do sistema não encontrada',
      });

      expect(prisma.transaction.count).not.toHaveBeenCalled();
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('lanca erro 409 quando categoria esta em uso por transacoes (categoryId)', async () => {
      const existing = makeCategory();
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(3);

      await expect(service.deleteSystemCategory('cat-1')).rejects.toMatchObject({
        statusCode: 409,
        message: 'Categoria em uso, não pode ser excluída',
      });

      expect(prisma.transaction.count).toHaveBeenCalledWith({
        where: { OR: [{ categoryId: 'cat-1' }, { subCategoryId: 'cat-1' }] },
      });
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('lanca erro 409 quando categoria possui subcategorias', async () => {
      const existing = makeCategory();
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(existing);
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.count as jest.Mock).mockResolvedValue(2);

      await expect(service.deleteSystemCategory('cat-1')).rejects.toMatchObject({
        statusCode: 409,
        message: 'Categoria possui subcategorias',
      });

      expect(prisma.category.count).toHaveBeenCalledWith({ where: { parentId: 'cat-1' } });
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });
  });

  describe('updateSystemCategory - montagem parcial de data', () => {
    it('inclui todos os campos quando informados', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(makeCategory());
      (prisma.category.update as jest.Mock).mockResolvedValue(makeCategory());

      await service.updateSystemCategory('cat-1', {
        name: 'Novo',
        parentId: 'p1',
        ruleType: 'LIFESTYLE',
        transactionType: 'income',
        icon: '💸',
        color: '#abc',
      } as any);

      expect((prisma.category.update as jest.Mock).mock.calls[0][0].data).toEqual({
        name: 'Novo',
        parentId: 'p1',
        ruleType: 'LIFESTYLE',
        transactionType: 'income',
        icon: '💸',
        color: '#abc',
      });
    });

    it('omite campos não informados', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(makeCategory());
      (prisma.category.update as jest.Mock).mockResolvedValue(makeCategory());

      await service.updateSystemCategory('cat-1', { name: 'Só Nome' } as any);

      expect((prisma.category.update as jest.Mock).mock.calls[0][0].data).toEqual({ name: 'Só Nome' });
    });

    it('lança 404 quando categoria de sistema não existe', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      await expect(service.updateSystemCategory('x', { name: 'a' } as any)).rejects.toMatchObject({ statusCode: 404 });
    });
  });
});
