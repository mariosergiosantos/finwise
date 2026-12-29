import { prisma } from '../../lib/prisma';

/**
 * Dados pessoais do usuario neste servico, para os direitos de portabilidade e de eliminacao
 * da LGPD (art. 18, V e VI). Chamado so pelo auth-service (ver as rotas).
 *
 * A exportacao devolve tudo o que o usuario tem aqui, sem filtrar por "o que a tela mostra": o
 * titular pode pedir a copia integral. A eliminacao e idempotente (repetir nao falha), porque o
 * job do auth-service tenta de novo ate todos os servicos confirmarem.
 */
export class InternalUserDataService {
  async export(userId: string) {
    const [
      accounts,
      institutions,
      categories,
      transactions,
      recurring,
      budgets,
      goals,
      importedFiles,
      categorizationRules,
      categoryVisibility,
      creditCardBills,
      openFinanceConnections,
      incomePlan,
      investments,
      financings,
      transferSuggestions,
      netWorthSnapshots,
      transactionRefunds,
      forecastIgnoredItems,
    ] = await Promise.all([
      prisma.account.findMany({ where: { userId } }),
      prisma.institution.findMany({ where: { userId } }),
      // So as categorias criadas por ele: as de sistema sao de todos.
      prisma.category.findMany({ where: { userId } }),
      prisma.transaction.findMany({ where: { userId }, orderBy: { transactionDate: 'asc' } }),
      prisma.recurringTransaction.findMany({ where: { userId } }),
      prisma.budget.findMany({ where: { userId }, orderBy: [{ year: 'asc' }, { month: 'asc' }] }),
      prisma.goal.findMany({ where: { userId }, include: { contributions: true } }),
      prisma.importedFile.findMany({ where: { userId } }),
      prisma.categorizationRule.findMany({ where: { userId } }),
      prisma.userCategoryVisibility.findMany({ where: { userId } }),
      prisma.creditCardBill.findMany({ where: { userId } }),
      prisma.openFinanceConnection.findMany({ where: { userId } }),
      prisma.userIncomePlan.findUnique({ where: { userId } }),
      prisma.investment.findMany({ where: { userId }, include: { movements: true } }),
      prisma.financing.findMany({ where: { userId } }),
      prisma.transferSuggestion.findMany({ where: { userId } }),
      prisma.netWorthSnapshot.findMany({ where: { userId }, orderBy: { month: 'asc' } }),
      prisma.transactionRefund.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      prisma.forecastIgnoredItem.findMany({ where: { userId } }),
    ]);

    return {
      accounts,
      institutions,
      categories,
      transactions,
      recurringTransactions: recurring,
      budgets,
      goals,
      importedFiles,
      categorizationRules,
      categoryVisibility,
      creditCardBills,
      openFinanceConnections,
      incomePlan,
      investments,
      financings,
      transferSuggestions,
      netWorthSnapshots,
      transactionRefunds,
      forecastIgnoredItems,
    };
  }

  /** Apaga tudo do usuario neste servico, na ordem que as chaves estrangeiras pedem. */
  async purge(userId: string): Promise<Record<string, number>> {
    // Eventos de webhook nao tem userId: ligam-se a conexao pelo itemId, lido antes de apagar.
    const connections = await prisma.openFinanceConnection.findMany({ where: { userId }, select: { itemId: true } });
    const itemIds = connections.map((connection) => connection.itemId);

    const [
      transferSuggestions,
      goalContributions,
      goals,
      budgets,
      transactions,
      creditCardBills,
      recurring,
      categorizationRules,
      categoryVisibility,
      importedFiles,
      investments,
      financings,
      webhookEvents,
      accounts,
      openFinanceConnections,
      institutions,
      categories,
      incomePlans,
      netWorthSnapshots,
      transactionRefunds,
      forecastIgnoredItems,
    ] = await prisma.$transaction([
      // Sugestoes apontam para transacoes (expenseId/incomeId): saem antes delas.
      prisma.transferSuggestion.deleteMany({ where: { userId } }),
      prisma.goalContribution.deleteMany({ where: { userId } }),
      prisma.goal.deleteMany({ where: { userId } }),
      prisma.budget.deleteMany({ where: { userId } }),
      prisma.transaction.deleteMany({ where: { userId } }),
      prisma.creditCardBill.deleteMany({ where: { userId } }),
      prisma.recurringTransaction.deleteMany({ where: { userId } }),
      prisma.categorizationRule.deleteMany({ where: { userId } }),
      prisma.userCategoryVisibility.deleteMany({ where: { userId } }),
      prisma.importedFile.deleteMany({ where: { userId } }),
      // Posicoes apontam para conta e instituicao: saem antes delas (os movimentos saem junto, em cascata).
      prisma.investment.deleteMany({ where: { userId } }),
      prisma.financing.deleteMany({ where: { userId } }),
      prisma.openFinanceWebhookEvent.deleteMany({ where: { itemId: { in: itemIds } } }),
      prisma.account.deleteMany({ where: { userId } }),
      prisma.openFinanceConnection.deleteMany({ where: { userId } }),
      prisma.institution.deleteMany({ where: { userId } }),
      prisma.category.deleteMany({ where: { userId } }),
      prisma.userIncomePlan.deleteMany({ where: { userId } }),
      // O que era de item do usuario ja saiu em cascata; isto garante que nada sobre.
      prisma.netWorthSnapshot.deleteMany({ where: { userId } }),
      prisma.transactionRefund.deleteMany({ where: { userId } }),
      prisma.forecastIgnoredItem.deleteMany({ where: { userId } }),
    ]);

    return {
      transferSuggestions: transferSuggestions.count,
      goalContributions: goalContributions.count,
      goals: goals.count,
      budgets: budgets.count,
      transactions: transactions.count,
      creditCardBills: creditCardBills.count,
      recurringTransactions: recurring.count,
      categorizationRules: categorizationRules.count,
      categoryVisibility: categoryVisibility.count,
      importedFiles: importedFiles.count,
      investments: investments.count,
      financings: financings.count,
      openFinanceWebhookEvents: webhookEvents.count,
      accounts: accounts.count,
      openFinanceConnections: openFinanceConnections.count,
      institutions: institutions.count,
      categories: categories.count,
      incomePlans: incomePlans.count,
      netWorthSnapshots: netWorthSnapshots.count,
      transactionRefunds: transactionRefunds.count,
      forecastIgnoredItems: forecastIgnoredItems.count,
    };
  }
}

export const internalUserDataService = new InternalUserDataService();
