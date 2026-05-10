import { prisma } from '../../lib/prisma';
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
  async create(data: { name: string; parentId?: string | null; ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null; transactionType?: 'income' | 'expense' | null }, userId: string) {
    return prisma.category.create({
      data: {
        name: data.name,
        parentId: data.parentId ?? null,
        ruleType: data.ruleType ?? null,
        transactionType: data.transactionType ?? null,
        userId,
        isSystem: false,
      },
    });
  }

  /** Atualiza categoria — somente categorias customizadas do próprio usuário. */
  async update(id: string, data: { name?: string; parentId?: string | null; ruleType?: 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | null; transactionType?: 'income' | 'expense' | null }, userId: string) {
    return prisma.category.update({
      where: { id, userId, isSystem: false },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.parentId !== undefined && { parentId: data.parentId }),
        ...(data.ruleType !== undefined && { ruleType: data.ruleType }),
        ...(data.transactionType !== undefined && { transactionType: data.transactionType }),
      },
    });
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
    return { ok: true } as const;
  }
}
