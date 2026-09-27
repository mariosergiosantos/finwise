import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { prisma } from '../../lib/prisma';

type ExistingCategory = {
  id: string;
  name: string;
  parent_id: string | null;
};

export class CategoryService {
  async findTree(userId: string) {
    const all = await prisma.category.findMany({
      where: { OR: [{ isSystem: true }, { userId }] },
      orderBy: { name: 'asc' },
    });

    const parents = all.filter((category) => !category.parentId);
    return parents.map((parent) => ({
      ...parent,
      children: all.filter((category) => category.parentId === parent.id),
    }));
  }

  async findAll(userId: string): Promise<ExistingCategory[]> {
    const all = await prisma.category.findMany({
      where: { OR: [{ isSystem: true }, { userId }] },
      orderBy: { name: 'asc' },
    });

    return all.map((category) => ({
      id: category.id,
      name: category.name,
      parent_id: category.parentId ?? null,
    }));
  }

  async findById(id: string, userId: string) {
    return prisma.category.findFirst({
      where: { id, OR: [{ isSystem: true }, { userId }] },
      include: { children: true },
    });
  }

  async create(
    data: {
      name: string;
      parentId?: string | null;
      ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null;
      transactionType?: 'income' | 'expense' | null;
      icon?: string | null;
      color?: string | null;
    },
    userId: string,
  ) {
    await assertCategoryOwnedBy(userId, [data.parentId]);

    return prisma.category.create({
      data: {
        name: data.name,
        parentId: data.parentId ?? null,
        ruleType: data.ruleType ?? null,
        transactionType: data.transactionType ?? null,
        icon: data.icon ?? null,
        color: data.color ?? null,
        userId,
        isSystem: false,
      },
    });
  }

  async update(
    id: string,
    data: {
      name?: string;
      parentId?: string | null;
      ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null;
      transactionType?: 'income' | 'expense' | null;
      icon?: string | null;
      color?: string | null;
    },
    userId: string,
  ) {
    await assertCategoryOwnedBy(userId, [data.parentId]);

    return prisma.category.update({
      where: { id, userId, isSystem: false },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.parentId !== undefined && { parentId: data.parentId }),
        ...(data.ruleType !== undefined && { ruleType: data.ruleType }),
        ...(data.transactionType !== undefined && { transactionType: data.transactionType }),
        ...(data.icon !== undefined && { icon: data.icon }),
        ...(data.color !== undefined && { color: data.color }),
      },
    });
  }

  async findVisibility(userId: string) {
    return prisma.userCategoryVisibility.findMany({
      where: { userId },
      select: { categoryId: true, hidden: true },
    });
  }

  async setVisibility(categoryId: string, hidden: boolean, userId: string) {
    const category = await prisma.category.findFirst({
      where: { id: categoryId, isSystem: true },
    });

    if (!category) {
      return { notFound: true } as const;
    }

    await prisma.userCategoryVisibility.upsert({
      where: { userId_categoryId: { userId, categoryId } },
      update: { hidden },
      create: { userId, categoryId, hidden },
    });

    return { ok: true } as const;
  }

  async delete(id: string, userId: string) {
    const category = await prisma.category.findFirst({
      where: { id, OR: [{ isSystem: true }, { userId }] },
    });

    if (!category) {
      return { notFound: true } as const;
    }
    if (category.isSystem) {
      return { forbidden: true } as const;
    }

    const inUse = await prisma.transaction.count({
      where: { OR: [{ categoryId: id }, { subCategoryId: id }] },
    });

    if (inUse > 0) {
      return { conflict: true } as const;
    }

    await prisma.category.delete({ where: { id } });
    return { ok: true } as const;
  }
}
