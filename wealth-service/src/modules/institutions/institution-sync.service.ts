import { prisma } from '../../lib/prisma';

/**
 * O nome da instituicao e uma copia: a fonte e o core-finance-service. Ao renomear la, o core chama
 * este servico para as posicoes vinculadas (por id) mostrarem o nome novo no resumo, no chat e na
 * exportacao. So mexe nas linhas do proprio usuario.
 */
export class InstitutionSyncService {
  async rename(userId: string, institutionId: string, name: string): Promise<{ investments: number; financings: number }> {
    const where = { userId, institutionId };
    const data = { institution: name };

    const [investments, financings] = await Promise.all([
      prisma.investment.updateMany({ where, data }),
      prisma.financing.updateMany({ where, data }),
    ]);

    return { investments: investments.count, financings: financings.count };
  }
}

export const institutionSyncService = new InstitutionSyncService();
