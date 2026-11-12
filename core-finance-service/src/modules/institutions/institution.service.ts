import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';

export interface InstitutionInput {
  name: string;
  sigla: string;
  color: string;
}

function isKnownError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

export class InstitutionService {
  async list(userId: string) {
    return prisma.institution.findMany({
      where: { userId },
      orderBy: { name: 'asc' },
    });
  }

  async create(userId: string, data: InstitutionInput) {
    try {
      const institution = await prisma.institution.create({
        data: { ...data, sigla: data.sigla.toUpperCase(), userId },
      });
      return institution;
    } catch (error) {
      if (isKnownError(error, 'P2002')) {
        return { duplicate: true } as const;
      }
      throw error;
    }
  }

  async update(userId: string, id: string, data: Partial<InstitutionInput>) {
    try {
      return await prisma.institution.update({
        where: { id, userId },
        data: { ...data, ...(data.sigla !== undefined ? { sigla: data.sigla.toUpperCase() } : {}) },
      });
    } catch (error) {
      if (isKnownError(error, 'P2025')) {
        return { notFound: true } as const;
      }
      if (isKnownError(error, 'P2002')) {
        return { duplicate: true } as const;
      }
      throw error;
    }
  }

  async delete(userId: string, id: string) {
    const institution = await prisma.institution.findUnique({ where: { id, userId } });

    if (!institution) {
      return { notFound: true } as const;
    }

    const linkedAccounts = await prisma.account.count({ where: { institutionId: id, userId } });

    if (linkedAccounts > 0) {
      return { conflict: true } as const;
    }

    try {
      await prisma.institution.delete({ where: { id, userId } });
      return { ok: true } as const;
    } catch (error) {
      if (isKnownError(error, 'P2025')) {
        return { notFound: true } as const;
      }
      throw error;
    }
  }
}

export const institutionService = new InstitutionService();
