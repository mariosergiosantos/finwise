import { prisma } from '../../lib/prisma';
import type { CreateSystemCategoryInput, UpdateSystemCategoryInput } from './internal-admin-categories.schema';

export class SystemCategoryService {
  async listSystemCategories() {
    const all = await prisma.category.findMany({
      where: { isSystem: true },
      orderBy: { name: 'asc' },
    });

    const parents = all.filter((category) => !category.parentId);
    return parents.map((parent) => ({
      ...parent,
      children: all.filter((category) => category.parentId === parent.id),
    }));
  }

  async getSystemCategory(id: string) {
    const category = await prisma.category.findFirst({
      where: { id, isSystem: true },
      include: { children: true },
    });

    if (!category) {
      throw Object.assign(new Error('Categoria do sistema não encontrada'), { statusCode: 404 });
    }

    return category;
  }

  async createSystemCategory(data: CreateSystemCategoryInput) {
    return prisma.category.create({
      data: {
        name: data.name,
        parentId: data.parentId ?? null,
        ruleType: data.ruleType ?? null,
        transactionType: data.transactionType ?? null,
        icon: data.icon ?? null,
        color: data.color ?? null,
        userId: null,
        isSystem: true,
      },
    });
  }

  async updateSystemCategory(id: string, data: UpdateSystemCategoryInput) {
    const existing = await prisma.category.findFirst({
      where: { id, isSystem: true },
    });

    if (!existing) {
      throw Object.assign(new Error('Categoria do sistema não encontrada'), { statusCode: 404 });
    }

    return prisma.category.update({
      where: { id },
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

  async deleteSystemCategory(id: string) {
    const existing = await prisma.category.findFirst({
      where: { id, isSystem: true },
    });

    if (!existing) {
      throw Object.assign(new Error('Categoria do sistema não encontrada'), { statusCode: 404 });
    }

    const inUse = await prisma.transaction.count({
      where: { OR: [{ categoryId: id }, { subCategoryId: id }] },
    });

    if (inUse > 0) {
      throw Object.assign(new Error('Categoria em uso, não pode ser excluída'), { statusCode: 409 });
    }

    const hasChildren = await prisma.category.count({
      where: { parentId: id },
    });

    if (hasChildren > 0) {
      throw Object.assign(new Error('Categoria possui subcategorias'), { statusCode: 409 });
    }

    await prisma.category.delete({ where: { id } });
  }
}
