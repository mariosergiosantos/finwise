import { ownedScopeWhere, transactionScopeWhere, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';

export interface FutureContributions {
  /** Aportes em metas registrados no periodo. */
  goalContributions: number;
  /** Entradas menos saidas de transferencias em contas de investimento (nunca negativo). */
  investmentTransfers: number;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Dinheiro guardado no periodo que nao aparece como despesa: aportes em metas e transferencias
 * para contas de investimento. Os dois sao movimentos entre contas proprias, por isso ficam fora
 * dos totais (`excludedFromTotals`) e precisam ser lidos aqui, separados das demais analises.
 *
 * As pontas de transferencia geradas por um aporte em meta (`goalContributionId`) nao entram na
 * segunda soma: o aporte ja foi contado na primeira. Resgates (saida da conta de investimento)
 * abatem as transferencias do mesmo periodo, ate zero.
 *
 * Aporte e resgate de posicao (`investmentMovementId`) tambem ficam de fora: na conta comum a ponta
 * conta como saida ou receita (entra pela categoria), e na conta `investment` (caixa da corretora,
 * WEA-03) o dinheiro ja foi contado pela transferencia que o levou para la.
 */
export async function findFutureContributions(scope: DataScope, startDate: Date, endDate: Date): Promise<FutureContributions> {
  const [goalSum, transfers] = await Promise.all([
    prisma.goalContribution.aggregate({
      _sum: { amount: true },
      where: {
        contributedAt: { gte: startDate, lte: endDate },
        goal: ownedScopeWhere(scope),
      },
    }),
    // totals-filter: nao-se-aplica (le so as pontas de transferencia para conta de investimento, que por definicao ficam fora dos totais)
    prisma.transaction.findMany({
      where: {
        ...transactionScopeWhere(scope),
        transferGroupId: { not: null },
        goalContributionId: null,
        investmentMovementId: null,
        account: { type: 'investment' },
        transactionDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, type: true },
    }),
  ]);

  let net = 0;
  for (const transfer of transfers) {
    const amount = Number(transfer.amount);
    net += transfer.type === 'income' ? amount : -amount;
  }

  return {
    goalContributions: round(Number(goalSum._sum.amount ?? 0)),
    investmentTransfers: round(Math.max(0, net)),
  };
}
