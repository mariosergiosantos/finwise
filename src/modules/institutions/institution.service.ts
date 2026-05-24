import { prisma } from '../../lib/prisma';

export class InstitutionService {
  async findAll(userId: string) {
    return prisma.institution.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
      include: {
        products: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async create(data: { name: string; sigla: string; color: string }, userId: string) {
    return prisma.institution.create({
      data: {
        ...data,
        userId,
      },
      include: {
        products: true,
      },
    });
  }

  async update(
    id: string,
    data: { name?: string; sigla?: string; color?: string },
    userId: string,
  ) {
    const result = await prisma.institution.updateMany({
      where: { id, userId },
      data,
    });

    if (result.count === 0) {
      return { notFound: true } as const;
    }

    const institution = await prisma.institution.findFirst({
      where: { id, userId },
      include: { products: true },
    });

    return institution ?? ({ notFound: true } as const);
  }

  async delete(id: string, userId: string) {
    const result = await prisma.institution.deleteMany({
      where: { id, userId },
    });

    return result.count === 0 ? ({ notFound: true } as const) : ({ ok: true } as const);
  }

  async createProduct(
    institutionId: string,
    data: { type: string; nickname?: string },
    userId: string,
  ) {
    const institution = await prisma.institution.findFirst({
      where: { id: institutionId, userId },
    });

    if (!institution) {
      return { notFound: true } as const;
    }

    const product = await prisma.institutionProduct.create({
      data: {
        institutionId,
        type: data.type,
        nickname: data.nickname ?? null,
      },
    });

    return { ok: true, product } as const;
  }

  async updateProduct(
    institutionId: string,
    productId: string,
    data: { type?: string; nickname?: string },
    userId: string,
  ) {
    const institution = await prisma.institution.findFirst({
      where: { id: institutionId, userId },
    });

    if (!institution) {
      return { notFound: true } as const;
    }

    const product = await prisma.institutionProduct.findFirst({
      where: { id: productId, institutionId },
    });

    if (!product) {
      return { notFound: true } as const;
    }

    const updatedProduct = await prisma.institutionProduct.update({
      where: { id: productId },
      data,
    });

    return { ok: true, product: updatedProduct } as const;
  }

  async deleteProduct(institutionId: string, productId: string, userId: string) {
    const institution = await prisma.institution.findFirst({
      where: { id: institutionId, userId },
    });

    if (!institution) {
      return { notFound: true } as const;
    }

    const result = await prisma.institutionProduct.deleteMany({
      where: { id: productId, institutionId },
    });

    return result.count === 0 ? ({ notFound: true } as const) : ({ ok: true } as const);
  }
}
