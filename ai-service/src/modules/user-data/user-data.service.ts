import { prisma } from '../../lib/prisma';

/**
 * Dados do usuario neste servico (insights gerados e o cache de categorizacao, que guarda a
 * descricao das transacoes dele), para a portabilidade e a eliminacao da LGPD (art. 18, V e VI).
 * Chamado so pelo auth-service; a eliminacao e idempotente.
 */
export class UserDataService {
  async export(userId: string) {
    const [aiInsights, financialInsights, transactionCache, companyIntelligence] = await Promise.all([
      prisma.aiInsight.findMany({ where: { userId } }),
      prisma.financialInsight.findMany({ where: { userId } }),
      prisma.transactionCache.findMany({ where: { userId } }),
      prisma.companyIntelligence.findMany({ where: { userId } }),
    ]);

    return { aiInsights, financialInsights, transactionCache, companyIntelligence };
  }

  async purge(userId: string): Promise<Record<string, number>> {
    const [aiInsights, financialInsights, transactionCache, companyIntelligence] = await prisma.$transaction([
      prisma.aiInsight.deleteMany({ where: { userId } }),
      prisma.financialInsight.deleteMany({ where: { userId } }),
      prisma.transactionCache.deleteMany({ where: { userId } }),
      prisma.companyIntelligence.deleteMany({ where: { userId } }),
    ]);

    return {
      aiInsights: aiInsights.count,
      financialInsights: financialInsights.count,
      transactionCache: transactionCache.count,
      companyIntelligence: companyIntelligence.count,
    };
  }
}

export const userDataService = new UserDataService();
