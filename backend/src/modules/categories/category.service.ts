import { prisma } from '../../lib/prisma';
import { coreFinanceServiceSyncClient } from '../../lib/core-finance-service-sync.client';
import type { ExistingCategory } from '../transactions/transactions.ai.service';

export class CategoryService {
  /** Retorna árvore hierárquica: categorias de sistema + customizadas do usuário. */
  async findTree(userId: string) {
    const all = await prisma.category.findMany({
      where: { OR: [{ isSystem: true }, { userId }] },
      orderBy: { name: 'asc' },
    });

    const parents = all.filter(c => !c.parentId);
    return parents.map(p => ({
      ...p,
      children: all.filter(c => c.parentId === p.id),
    }));
  }

  /** Retorna lista plana com parent_id snake_case — compatível com ExistingCategory do AI service. */
  async findAll(userId: string): Promise<ExistingCategory[]> {
    const all = await prisma.category.findMany({
      where: { OR: [{ isSystem: true }, { userId }] },
      orderBy: { name: 'asc' },
    });
    return all.map(c => ({ id: c.id, name: c.name, parent_id: c.parentId ?? null }));
  }

  /** Busca categoria por ID — deve ser do sistema ou pertencer ao usuário. */
  async findById(id: string, userId: string) {
    return prisma.category.findFirst({
      where: { id, OR: [{ isSystem: true }, { userId }] },
      include: { children: true },
    });
  }

  /** Cria categoria customizada (isSystem = false) vinculada ao usuário. */
  async create(data: { name: string; parentId?: string | null; ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null; transactionType?: 'income' | 'expense' | null; icon?: string | null; color?: string | null }, userId: string) {
    const category = await prisma.category.create({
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

    await coreFinanceServiceSyncClient.syncCategory({
      id: category.id,
      userId: category.userId,
      name: category.name,
      parentId: category.parentId ?? null,
      ruleType: category.ruleType,
      transactionType: category.transactionType,
      icon: category.icon ?? null,
      color: category.color ?? null,
      isSystem: category.isSystem,
    });

    return category;
  }

  /** Atualiza categoria — somente categorias customizadas do próprio usuário. */
  async update(id: string, data: { name?: string; parentId?: string | null; ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null; transactionType?: 'income' | 'expense' | null; icon?: string | null; color?: string | null }, userId: string) {
    const category = await prisma.category.update({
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

    await coreFinanceServiceSyncClient.syncCategory({
      id: category.id,
      userId: category.userId,
      name: category.name,
      parentId: category.parentId ?? null,
      ruleType: category.ruleType,
      transactionType: category.transactionType,
      icon: category.icon ?? null,
      color: category.color ?? null,
      isSystem: category.isSystem,
    });

    return category;
  }

  /** Retorna preferências de visibilidade das categorias de sistema do usuário. */
  async findVisibility(userId: string) {
    return prisma.userCategoryVisibility.findMany({
      where: { userId },
      select: { categoryId: true, hidden: true },
    });
  }

  /** Cria ou atualiza a visibilidade de uma categoria de sistema para o usuário. */
  async setVisibility(categoryId: string, hidden: boolean, userId: string) {
    const category = await prisma.category.findFirst({
      where: { id: categoryId, isSystem: true },
    });
    if (!category) return { notFound: true } as const;

    await prisma.userCategoryVisibility.upsert({
      where: { userId_categoryId: { userId, categoryId } },
      update: { hidden },
      create: { userId, categoryId, hidden },
    });
    await coreFinanceServiceSyncClient.syncCategoryVisibility({ userId, categoryId, hidden });
    return { ok: true } as const;
  }

  /** Deleta categoria customizada sem transações vinculadas. */
  async delete(id: string, userId: string) {
    const category = await prisma.category.findFirst({
      where: { id, OR: [{ isSystem: true }, { userId }] },
    });

    if (!category) return { notFound: true } as const;
    if (category.isSystem) return { forbidden: true } as const;

    const inUse = await prisma.transaction.count({
      where: { OR: [{ categoryId: id }, { subCategoryId: id }] },
    });
    if (inUse > 0) return { conflict: true } as const;

    await prisma.category.delete({ where: { id } });
    await coreFinanceServiceSyncClient.deleteCategory(id);
    return { ok: true } as const;
  }
}
