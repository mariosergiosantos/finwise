import { prisma } from '../../lib/prisma';

export class InstitutionService {
  async findAll(userId: string) {
    return prisma.institution.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      include: { products: { orderBy: { createdAt: 'asc' } } },
    });
  }

  async create(data: { name: string; sigla: string; color: string }, userId: string) {
    return prisma.institution.create({
      data: { ...data, userId },
      include: { products: true },
    });
  }

  async update(id: string, data: { name?: string; sigla?: string; color?: string }, userId: string) {
    return prisma.institution.update({
      where: { id, userId },
      data,
      include: { products: true },
    });
  }

  async delete(id: string, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id, userId } });
    if (!institution) return { notFound: true } as const;
    await prisma.institution.delete({ where: { id } });
    return { ok: true } as const;
  }

  async createProduct(institutionId: string, data: { type: string; nickname?: string }, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    const product = await prisma.institutionProduct.create({
      data: { institutionId, type: data.type, nickname: data.nickname ?? null },
    });
    return { ok: true, product } as const;
  }

  async updateProduct(institutionId: string, productId: string, data: { type?: string; nickname?: string }, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    try {
      const product = await prisma.institutionProduct.update({
        where: { id: productId, institutionId },
        data,
      });
      return { ok: true, product } as const;
    } catch (err: any) {
      if (err?.code === 'P2025') return { notFound: true } as const;
      throw err;
    }
  }

  async deleteProduct(institutionId: string, productId: string, userId: string) {
    const institution = await prisma.institution.findFirst({ where: { id: institutionId, userId } });
    if (!institution) return { notFound: true } as const;
    try {
      await prisma.institutionProduct.delete({ where: { id: productId, institutionId } });
      return { ok: true } as const;
    } catch (err: any) {
      if (err?.code === 'P2025') return { notFound: true } as const;
      throw err;
    }
  }
}
