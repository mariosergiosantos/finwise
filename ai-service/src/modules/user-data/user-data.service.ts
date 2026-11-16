import { prisma } from '../../lib/prisma';

/**
 * Dados do usuario neste servico (insights gerados, o cache de categorizacao, que guarda a
 * descricao das transacoes dele, e o historico do chat com os dados), para a portabilidade e a eliminacao da LGPD (art. 18, V e VI).
 * Chamado so pelo auth-service; a eliminacao e idempotente.
 */
export class UserDataService {
  async export(userId: string) {
    const [aiInsights, financialInsights, transactionCache, companyIntelligence, chatConversations] = await Promise.all([
      prisma.aiInsight.findMany({ where: { userId } }),
      prisma.financialInsight.findMany({ where: { userId } }),
      prisma.transactionCache.findMany({ where: { userId } }),
      prisma.companyIntelligence.findMany({ where: { userId } }),
      // Inclui o rastro das ferramentas (nome e argumentos das consultas), que tambem e dado do usuario.
      prisma.chatConversation.findMany({ where: { userId }, include: { messages: { orderBy: { createdAt: 'asc' } } } }),
    ]);

    return { aiInsights, financialInsights, transactionCache, companyIntelligence, chatConversations };
  }

  async purge(userId: string): Promise<Record<string, number>> {
    const [aiInsights, financialInsights, transactionCache, companyIntelligence, chatMessages, chatConversations] = await prisma.$transaction([
      prisma.aiInsight.deleteMany({ where: { userId } }),
      prisma.financialInsight.deleteMany({ where: { userId } }),
      prisma.transactionCache.deleteMany({ where: { userId } }),
      prisma.companyIntelligence.deleteMany({ where: { userId } }),
      prisma.chatMessage.deleteMany({ where: { userId } }),
      prisma.chatConversation.deleteMany({ where: { userId } }),
    ]);

    return {
      aiInsights: aiInsights.count,
      financialInsights: financialInsights.count,
      transactionCache: transactionCache.count,
      companyIntelligence: companyIntelligence.count,
      chatMessages: chatMessages.count,
      chatConversations: chatConversations.count,
    };
  }
}

export const userDataService = new UserDataService();
