import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { prisma } from '../../lib/prisma';

type ExistingCategory = {
  id: string;
  name: string;
  parent_id: string | null;
};

export type CategorizationCategory = ExistingCategory & { transaction_type: 'income' | 'expense' | null };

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

  /**
   * Categorias oferecidas a IA: com o tipo que aceitam e sem as que o usuario ocultou
   * (uma sub tambem some se o pai estiver oculto). `findAll` segue completo porque
   * valida categorias ja gravadas em transacoes antigas.
   */
  async findAllForCategorization(userId: string): Promise<CategorizationCategory[]> {
    const [all, hidden] = await Promise.all([
      prisma.category.findMany({
        where: { OR: [{ isSystem: true }, { userId }] },
        orderBy: { name: 'asc' },
      }),
      prisma.userCategoryVisibility.findMany({ where: { userId, hidden: true }, select: { categoryId: true } }),
    ]);

    const hiddenIds = new Set(hidden.map((row) => row.categoryId));

    return all
      .filter((category) => !hiddenIds.has(category.id) && !(category.parentId && hiddenIds.has(category.parentId)))
      .map((category) => ({
        id: category.id,
        name: category.name,
        parent_id: category.parentId ?? null,
        transaction_type: category.transactionType ?? null,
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
      return { conflict: 'transactions' } as const;
    }

    // `categories.parent_id` nao tem ON DELETE: apagar o pai com subcategorias estourava a FK (500).
    if ((await prisma.category.count({ where: { parentId: id } })) > 0) {
      return { conflict: 'children' } as const;
    }

    // A FK de `budgets.category_id` e RESTRICT e "excluir orcamento" so inativa a linha (versao
    // `active = false`): sem apagar essas linhas a categoria nunca mais podia ser excluida (TX-04).
    // A categoria e do usuario e nao tem lancamentos, entao nao ha gasto cujo historico se perca.
    await prisma.$transaction([
      prisma.budget.deleteMany({ where: { categoryId: id, userId } }),
      prisma.category.delete({ where: { id } }),
    ]);
    return { ok: true } as const;
  }
}
