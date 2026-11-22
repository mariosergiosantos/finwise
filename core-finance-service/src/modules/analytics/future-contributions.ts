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
 * segunda soma: o aporte ja foi contado na primeira. Aportes e resgates de investimento
 * (`investmentMovementId`) entram pela terceira consulta, pela ponta na conta comum. Resgates (saida da conta de investimento)
 * abatem os aportes do mesmo periodo, ate zero.
 *
 * Quando a ponta do aporte/resgate fica numa conta `investment` (caixa da corretora, WEA-03), as duas
 * consultas a veem e se anulam: a segunda a le com o sinal da ponta e a terceira com o sinal oposto.
 * Isso e proposital: transferir para a corretora ja contou o dinheiro (segunda consulta); levar o caixa
 * para a posicao nao guarda dinheiro novo.
 */
export async function findFutureContributions(scope: DataScope, startDate: Date, endDate: Date): Promise<FutureContributions> {
  const [goalSum, transfers, movementLegs] = await Promise.all([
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
        account: { type: 'investment' },
        transactionDate: { gte: startDate, lte: endDate },
      },
      select: { amount: true, type: true },
    }),
    // totals-filter: nao-se-aplica (le so as pontas de aporte/resgate de investimento, que por definicao ficam fora dos totais)
    prisma.transaction.findMany({
      where: {
        ...transactionScopeWhere(scope),
        investmentMovementId: { not: null },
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
  // A ponta do aporte/resgate fica na conta de origem/destino (nao na de investimento): saida = aporte, entrada = resgate.
  for (const leg of movementLegs) {
    const amount = Number(leg.amount);
    net += leg.type === 'expense' ? amount : -amount;
  }

  return {
    goalContributions: round(Number(goalSum._sum.amount ?? 0)),
    investmentTransfers: round(Math.max(0, net)),
  };
}
