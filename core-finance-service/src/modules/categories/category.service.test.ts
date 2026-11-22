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
    userCategoryVisibility: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    transaction: {
      count: jest.fn(),
    },
    budget: {
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

import { prisma } from '../../lib/prisma';
import { CategoryService } from './category.service';

const service = new CategoryService();

describe('CategoryService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('findAllForCategorization', () => {
    it('inclui o tipo aceito e remove categorias ocultas e subs de pai oculto', async () => {
      (prisma.category.findMany as jest.Mock).mockResolvedValue([
        { id: 'p1', name: 'Alimentação', parentId: null, transactionType: 'expense' },
        { id: 's1', name: 'Restaurante', parentId: 'p1', transactionType: 'expense' },
        { id: 'p2', name: 'Lazer', parentId: null, transactionType: 'expense' },
        { id: 's2', name: 'Cinema', parentId: 'p2', transactionType: 'expense' },
        { id: 's3', name: 'Jogos', parentId: 'p1', transactionType: null },
        { id: 'p3', name: 'Outros', parentId: null, transactionType: null },
      ]);
      (prisma.userCategoryVisibility.findMany as jest.Mock).mockResolvedValue([{ categoryId: 'p2' }, { categoryId: 's3' }]);

      const result = await service.findAllForCategorization('user-1');

      expect(prisma.userCategoryVisibility.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', hidden: true },
        select: { categoryId: true },
      });
      expect(result).toEqual([
        { id: 'p1', name: 'Alimentação', parent_id: null, transaction_type: 'expense' },
        { id: 's1', name: 'Restaurante', parent_id: 'p1', transaction_type: 'expense' },
        { id: 'p3', name: 'Outros', parent_id: null, transaction_type: null },
      ]);
    });
  });

  describe('findTree', () => {
    it('agrupa filhos sob seus pais e inclui categorias de sistema e do usuário', async () => {
      (prisma.category.findMany as jest.Mock).mockResolvedValue([
        { id: 'p1', name: 'Pai', parentId: null },
        { id: 'c1', name: 'Filho', parentId: 'p1' },
        { id: 'p2', name: 'Pai2', parentId: null },
      ]);

      const result = await service.findTree('user-1');

      expect(prisma.category.findMany).toHaveBeenCalledWith({
        where: { OR: [{ isSystem: true }, { userId: 'user-1' }] },
        orderBy: { name: 'asc' },
      });
      expect(result).toHaveLength(2);
      expect(result[0].children).toEqual([{ id: 'c1', name: 'Filho', parentId: 'p1' }]);
      expect(result[1].children).toEqual([]);
    });
  });

  describe('findAll', () => {
    it('mapeia parentId para parent_id (null quando ausente)', async () => {
      (prisma.category.findMany as jest.Mock).mockResolvedValue([
        { id: 'c1', name: 'A', parentId: 'p1' },
        { id: 'c2', name: 'B', parentId: undefined },
      ]);

      const result = await service.findAll('user-1');

      expect(result).toEqual([
        { id: 'c1', name: 'A', parent_id: 'p1' },
        { id: 'c2', name: 'B', parent_id: null },
      ]);
    });
  });

  describe('findById', () => {
    it('busca por id escopado e inclui filhos', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', children: [] });
      await service.findById('c1', 'user-1');
      expect(prisma.category.findFirst).toHaveBeenCalledWith({
        where: { id: 'c1', OR: [{ isSystem: true }, { userId: 'user-1' }] },
        include: { children: true },
      });
    });
  });

  describe('create', () => {
    beforeEach(() => {
      (prisma.category.count as jest.Mock).mockResolvedValue(1);
    });

    it('nao valida posse quando parentId nao informado', async () => {
      (prisma.category.create as jest.Mock).mockResolvedValue({ id: 'new' });
      await service.create({ name: 'Nova' }, 'user-1');
      expect(prisma.category.count).not.toHaveBeenCalled();
    });

    it('rejeita com 400 quando parentId pertence a outro usuario', async () => {
      (prisma.category.count as jest.Mock).mockResolvedValue(0);

      await expect(
        service.create({ name: 'Filha', parentId: 'categoria-de-outro' }, 'user-1'),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.category.create).not.toHaveBeenCalled();
    });

    it('aplica defaults null e isSystem false', async () => {
      (prisma.category.create as jest.Mock).mockResolvedValue({ id: 'new' });
      await service.create({ name: 'Nova' }, 'user-1');
      expect(prisma.category.create).toHaveBeenCalledWith({
        data: {
          name: 'Nova',
          parentId: null,
          ruleType: null,
          transactionType: null,
          icon: null,
          color: null,
          userId: 'user-1',
          isSystem: false,
        },
      });
    });

    it('preserva valores informados', async () => {
      (prisma.category.create as jest.Mock).mockResolvedValue({ id: 'new' });
      await service.create(
        { name: 'X', parentId: 'p1', ruleType: 'ESSENTIAL', transactionType: 'expense', icon: 'i', color: '#fff' },
        'user-1',
      );
      expect((prisma.category.create as jest.Mock).mock.calls[0][0].data).toMatchObject({
        parentId: 'p1',
        ruleType: 'ESSENTIAL',
        transactionType: 'expense',
        icon: 'i',
        color: '#fff',
      });
    });
  });

  describe('update', () => {
    beforeEach(() => {
      (prisma.category.count as jest.Mock).mockResolvedValue(1);
    });

    it('rejeita com 400 quando novo parentId pertence a outro usuario', async () => {
      (prisma.category.count as jest.Mock).mockResolvedValue(0);

      await expect(
        service.update('c1', { parentId: 'categoria-de-outro' }, 'user-1'),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.category.update).not.toHaveBeenCalled();
    });

    it('inclui apenas campos definidos no data', async () => {
      (prisma.category.update as jest.Mock).mockResolvedValue({ id: 'c1' });
      await service.update('c1', { name: 'Novo', color: '#000' }, 'user-1');
      expect(prisma.category.update).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1', isSystem: false },
        data: { name: 'Novo', color: '#000' },
      });
    });

    it('permite definir parentId como null explicitamente', async () => {
      (prisma.category.update as jest.Mock).mockResolvedValue({ id: 'c1' });
      await service.update('c1', { parentId: null }, 'user-1');
      expect((prisma.category.update as jest.Mock).mock.calls[0][0].data).toEqual({ parentId: null });
    });
  });

  describe('findVisibility', () => {
    it('retorna visibilidades do usuário', async () => {
      (prisma.userCategoryVisibility.findMany as jest.Mock).mockResolvedValue([{ categoryId: 'c1', hidden: true }]);
      const result = await service.findVisibility('user-1');
      expect(prisma.userCategoryVisibility.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: { categoryId: true, hidden: true },
      });
      expect(result).toEqual([{ categoryId: 'c1', hidden: true }]);
    });
  });

  describe('setVisibility', () => {
    it('retorna notFound quando categoria de sistema inexistente', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      const result = await service.setVisibility('c1', true, 'user-1');
      expect(result).toEqual({ notFound: true });
      expect(prisma.userCategoryVisibility.upsert).not.toHaveBeenCalled();
    });

    it('faz upsert de visibilidade e retorna ok', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: true });
      (prisma.userCategoryVisibility.upsert as jest.Mock).mockResolvedValue({});
      const result = await service.setVisibility('c1', true, 'user-1');
      expect(prisma.userCategoryVisibility.upsert).toHaveBeenCalledWith({
        where: { userId_categoryId: { userId: 'user-1', categoryId: 'c1' } },
        update: { hidden: true },
        create: { userId: 'user-1', categoryId: 'c1', hidden: true },
      });
      expect(result).toEqual({ ok: true });
    });
  });

  describe('delete', () => {
    it('retorna notFound quando categoria não existe', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);
      expect(await service.delete('c1', 'user-1')).toEqual({ notFound: true });
    });

    it('retorna forbidden para categoria de sistema', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: true });
      expect(await service.delete('c1', 'user-1')).toEqual({ forbidden: true });
    });

    it('retorna conflict quando categoria está em uso', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: false });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(3);
      expect(await service.delete('c1', 'user-1')).toEqual({ conflict: 'transactions' });
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('retorna conflict quando a categoria tem subcategorias (a FK de parent_id daria 500)', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: false });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.count as jest.Mock).mockResolvedValue(2);
      expect(await service.delete('c1', 'user-1')).toEqual({ conflict: 'children' });
      expect(prisma.category.count).toHaveBeenCalledWith({ where: { parentId: 'c1' } });
      expect(prisma.category.delete).not.toHaveBeenCalled();
    });

    it('apaga junto os orçamentos da categoria (a FK é RESTRICT e o "excluir orçamento" só inativa a linha) (TX-04)', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: false });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.count as jest.Mock).mockResolvedValue(0);
      (prisma.budget.deleteMany as jest.Mock).mockReturnValue('budget-op');
      (prisma.category.delete as jest.Mock).mockReturnValue('category-op');
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);

      expect(await service.delete('c1', 'user-1')).toEqual({ ok: true });

      expect(prisma.budget.deleteMany).toHaveBeenCalledWith({ where: { categoryId: 'c1', userId: 'user-1' } });
      expect(prisma.$transaction).toHaveBeenCalledWith(['budget-op', 'category-op']);
    });

    it('deleta e retorna ok quando não está em uso', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'c1', isSystem: false });
      (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
      (prisma.category.count as jest.Mock).mockResolvedValue(0);
      (prisma.$transaction as jest.Mock).mockResolvedValue([]);
      expect(await service.delete('c1', 'user-1')).toEqual({ ok: true });
      expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'c1' } });
    });
  });
});
