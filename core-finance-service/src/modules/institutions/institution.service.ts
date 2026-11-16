import { Prisma } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../lib/prisma';
import { WealthServiceClient } from '../../lib/wealth-service.client';

export interface InstitutionInput {
  name: string;
  sigla: string;
  color: string;
}

function isKnownError(error: unknown, code: string): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === code;
}

/** Quem guarda o nome da instituicao como copia (wealth) e precisa saber do rename. */
export interface InstitutionNameFollower {
  renameInstitution(userId: string, institutionId: string, name: string): Promise<void>;
}

function defaultFollower(): InstitutionNameFollower | null {
  return env.WEALTH_SERVICE_URL ? new WealthServiceClient(env.WEALTH_SERVICE_URL) : null;
}

export class InstitutionService {
  constructor(private readonly wealth: InstitutionNameFollower | null = defaultFollower()) {}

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
      const updated = await prisma.institution.update({
        where: { id, userId },
        data: { ...data, ...(data.sigla !== undefined ? { sigla: data.sigla.toUpperCase() } : {}) },
      });
      if (data.name !== undefined) await this.followRename(userId, id, updated.name);
      return updated;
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

  /**
   * Investimentos e financiamentos vivem em outro banco e guardam o nome como copia. Falha aqui nao
   * desfaz o rename: a copia se acerta na proxima edicao do registro ou no proximo sync.
   */
  private async followRename(userId: string, id: string, name: string): Promise<void> {
    if (!this.wealth) return;

    try {
      await this.wealth.renameInstitution(userId, id, name);
    } catch (error) {
      console.warn(`[institutions] nao foi possivel propagar o novo nome da instituicao ${id} ao wealth-service:`, error);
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
