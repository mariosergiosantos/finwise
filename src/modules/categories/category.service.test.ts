import { CategoryService } from './category.service';
import { prisma } from '../../lib/prisma';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    category: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    transaction: {
      count: jest.fn(),
    },
    userCategoryVisibility: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
  },
}));

describe('CategoryService', () => {
  const service = new CategoryService();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should build the category tree with parent and children', async () => {
    (prisma.category.findMany as jest.Mock).mockResolvedValue([
      { id: 'parent-1', name: 'Alimentacao', parentId: null, isSystem: true },
      { id: 'child-1', name: 'Restaurante', parentId: 'parent-1', isSystem: true },
      { id: 'parent-2', name: 'Moradia', parentId: null, isSystem: false },
    ]);

    const result = await service.findTree('user-1');

    expect(prisma.category.findMany).toHaveBeenCalledWith({
      where: { OR: [{ isSystem: true }, { userId: 'user-1' }] },
      orderBy: { name: 'asc' },
    });
    expect(result).toEqual([
      expect.objectContaining({
        id: 'parent-1',
        children: [expect.objectContaining({ id: 'child-1' })],
      }),
      expect.objectContaining({
        id: 'parent-2',
        children: [],
      }),
    ]);
  });

  it('should map categories to ExistingCategory format in findAll', async () => {
    (prisma.category.findMany as jest.Mock).mockResolvedValue([
      { id: 'parent-1', name: 'Alimentacao', parentId: null },
      { id: 'child-1', name: 'Restaurante', parentId: 'parent-1' },
    ]);

    const result = await service.findAll('user-1');

    expect(result).toEqual([
      { id: 'parent-1', name: 'Alimentacao', parent_id: null },
      { id: 'child-1', name: 'Restaurante', parent_id: 'parent-1' },
    ]);
  });

  it('should lookup a category by id with children included', async () => {
    (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'parent-1', children: [] });

    const result = await service.findById('parent-1', 'user-1');

    expect(prisma.category.findFirst).toHaveBeenCalledWith({
      where: { id: 'parent-1', OR: [{ isSystem: true }, { userId: 'user-1' }] },
      include: { children: true },
    });
    expect(result).toEqual({ id: 'parent-1', children: [] });
  });

  it('should create a custom category with null defaults', async () => {
    (prisma.category.create as jest.Mock).mockResolvedValue({ id: 'created-1' });

    await service.create({ name: 'Nova Categoria' }, 'user-1');

    expect(prisma.category.create).toHaveBeenCalledWith({
      data: {
        name: 'Nova Categoria',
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

  it('should create a category with icon and color when provided', async () => {
    (prisma.category.create as jest.Mock).mockResolvedValue({ id: 'created-2' });

    await service.create({ name: 'Lazer', icon: '🎮', color: '#6366f1' }, 'user-1');

    expect(prisma.category.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ icon: '🎮', color: '#6366f1' }),
    });
  });

  it('should update only the provided fields', async () => {
    (prisma.category.update as jest.Mock).mockResolvedValue({ id: 'updated-1' });

    await service.update('cat-1', { name: 'Renomeada', transactionType: 'expense' }, 'user-1');

    expect(prisma.category.update).toHaveBeenCalledWith({
      where: { id: 'cat-1', userId: 'user-1', isSystem: false },
      data: {
        name: 'Renomeada',
        transactionType: 'expense',
      },
    });
  });

  it('should return notFound when the category does not exist', async () => {
    (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.delete('cat-1', 'user-1')).resolves.toEqual({ notFound: true });
  });

  it('should return forbidden when trying to delete a system category', async () => {
    (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'cat-1', isSystem: true });

    await expect(service.delete('cat-1', 'user-1')).resolves.toEqual({ forbidden: true });
  });

  it('should return conflict when the category is still in use', async () => {
    (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'cat-1', isSystem: false });
    (prisma.transaction.count as jest.Mock).mockResolvedValue(2);

    await expect(service.delete('cat-1', 'user-1')).resolves.toEqual({ conflict: true });
  });

  it('should delete the category when it is safe to remove', async () => {
    (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'cat-1', isSystem: false });
    (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
    (prisma.category.delete as jest.Mock).mockResolvedValue({ id: 'cat-1' });

    await expect(service.delete('cat-1', 'user-1')).resolves.toEqual({ ok: true });

    expect(prisma.category.delete).toHaveBeenCalledWith({ where: { id: 'cat-1' } });
  });

  describe('findVisibility', () => {
    it('should return visibility preferences for the user', async () => {
      const mockVisibility = [{ categoryId: 'sys-1', hidden: true }];
      (prisma.userCategoryVisibility.findMany as jest.Mock).mockResolvedValue(mockVisibility);

      const result = await service.findVisibility('user-1');

      expect(prisma.userCategoryVisibility.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        select: { categoryId: true, hidden: true },
      });
      expect(result).toEqual(mockVisibility);
    });
  });

  describe('setVisibility', () => {
    it('should return notFound when the system category does not exist', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.setVisibility('sys-1', true, 'user-1');

      expect(result).toEqual({ notFound: true });
      expect(prisma.userCategoryVisibility.upsert).not.toHaveBeenCalled();
    });

    it('should upsert visibility and return ok when category exists', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'sys-1', isSystem: true });
      (prisma.userCategoryVisibility.upsert as jest.Mock).mockResolvedValue({});

      const result = await service.setVisibility('sys-1', true, 'user-1');

      expect(prisma.userCategoryVisibility.upsert).toHaveBeenCalledWith({
        where: { userId_categoryId: { userId: 'user-1', categoryId: 'sys-1' } },
        update: { hidden: true },
        create: { userId: 'user-1', categoryId: 'sys-1', hidden: true },
      });
      expect(result).toEqual({ ok: true });
    });

    it('should upsert with hidden: false to make a category visible again', async () => {
      (prisma.category.findFirst as jest.Mock).mockResolvedValue({ id: 'sys-1', isSystem: true });
      (prisma.userCategoryVisibility.upsert as jest.Mock).mockResolvedValue({});

      await service.setVisibility('sys-1', false, 'user-1');

      expect(prisma.userCategoryVisibility.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: { hidden: false }, create: expect.objectContaining({ hidden: false }) })
      );
    });
  });
});
