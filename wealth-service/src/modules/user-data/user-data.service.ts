import { prisma } from '../../lib/prisma';

/**
 * Dados pessoais do usuario neste servico (investimentos, financiamentos e as instituicoes
 * com seus produtos), para a portabilidade e a eliminacao da LGPD (art. 18, V e VI). Chamado
 * so pelo auth-service. A eliminacao e idempotente: o job de la tenta de novo ate todos os
 * servicos confirmarem.
 */
export class UserDataService {
  async export(userId: string) {
    const [institutions, investments, financings] = await Promise.all([
      prisma.institution.findMany({ where: { userId }, include: { products: true } }),
      prisma.investment.findMany({ where: { userId } }),
      prisma.financing.findMany({ where: { userId } }),
    ]);

    return { institutions, investments, financings };
  }

  async purge(userId: string): Promise<Record<string, number>> {
    // Os produtos saem junto com a instituicao (onDelete: Cascade).
    const [investments, financings, institutions] = await prisma.$transaction([
      prisma.investment.deleteMany({ where: { userId } }),
      prisma.financing.deleteMany({ where: { userId } }),
      prisma.institution.deleteMany({ where: { userId } }),
    ]);

    return { investments: investments.count, financings: financings.count, institutions: institutions.count };
  }
}

export const userDataService = new UserDataService();
