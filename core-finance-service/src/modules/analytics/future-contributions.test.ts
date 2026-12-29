jest.mock('../../lib/prisma', () => ({
  prisma: {
    goalContribution: { aggregate: jest.fn() },
    transaction: { findMany: jest.fn() },
  },
}));

import { selfScope, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { findFutureContributions } from './future-contributions';

const aggregate = prisma.goalContribution.aggregate as jest.Mock;
const findMany = prisma.transaction.findMany as jest.Mock;
const start = new Date(Date.UTC(2026, 10, 1));
const end = new Date(Date.UTC(2026, 10, 30, 23, 59, 59, 999));

beforeEach(() => jest.resetAllMocks());

function mockTransactions(transfers: unknown[]) {
  findMany.mockResolvedValue(transfers);
}

describe('findFutureContributions', () => {
  it('soma aportes em metas e o líquido das transferências para contas de investimento', async () => {
    aggregate.mockResolvedValue({ _sum: { amount: '350.5' } });
    mockTransactions([
      { amount: '1000', type: 'income' },
      { amount: '200', type: 'expense' },
    ]);

    await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toEqual({
      goalContributions: 350.5,
      investmentTransfers: 800,
    });

    expect(aggregate).toHaveBeenCalledWith({
      _sum: { amount: true },
      where: { contributedAt: { gte: start, lte: end }, goal: { userId: 'me' } },
    });
    // As pontas de um aporte em meta já entram na primeira soma: não contam de novo.
    expect(findMany.mock.calls[0][0].where).toEqual({
      userId: 'me',
      transferGroupId: { not: null },
      goalContributionId: null,
      investmentMovementId: null,
      account: { type: 'investment' },
      transactionDate: { gte: start, lte: end },
    });
  });

  it('resgate maior que os aportes do mês não deixa a fatia negativa', async () => {
    aggregate.mockResolvedValue({ _sum: { amount: null } });
    mockTransactions([{ amount: '500', type: 'expense' }]);

    await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toEqual({
      goalContributions: 0,
      investmentTransfers: 0,
    });
  });

  it('na visão familiar usa metas compartilhadas e contas compartilhadas dos outros membros', async () => {
    const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
    aggregate.mockResolvedValue({ _sum: { amount: null } });
    mockTransactions([]);

    await findFutureContributions(family, start, end);

    expect(aggregate.mock.calls[0][0].where.goal).toEqual({
      OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }],
    });
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, account: { sharedWithFamily: true } }],
      account: { type: 'investment' },
    });
  });

  it('aporte e resgate de posição não são somados à parte: a ponta conta como saída ou receita', async () => {
    aggregate.mockResolvedValue({ _sum: { amount: null } });
    mockTransactions([{ amount: '1000', type: 'income' }]);

    await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toMatchObject({ investmentTransfers: 1000 });
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  describe('WEA-03: aporte que sai do caixa da corretora', () => {
    type Row = { amount: string; type: 'income' | 'expense'; transferGroupId: string | null; goalContributionId: string | null; investmentMovementId: string | null; accountType: string };

    /** Banco em memoria que aplica so os filtros que as duas consultas de pontas usam. */
    function mockLedger(rows: Row[]) {
      findMany.mockImplementation(async ({ where }: { where: Record<string, any> }) =>
        rows
          .filter((row) => {
            if (where.investmentMovementId === null && row.investmentMovementId !== null) return false;
            return row.transferGroupId !== null && row.goalContributionId === null && row.accountType === where.account.type;
          })
          .map(({ amount, type }) => ({ amount, type })),
      );
    }

    const leg = (overrides: Partial<Row>): Row => ({
      amount: '1000',
      type: 'expense',
      transferGroupId: null,
      goalContributionId: null,
      investmentMovementId: null,
      accountType: 'checking',
      ...overrides,
    });
    const transferToBroker = [
      leg({ type: 'expense', transferGroupId: 'g1', accountType: 'checking' }),
      leg({ type: 'income', transferGroupId: 'g1', accountType: 'investment' }),
    ];

    it('transfere 1000 para a corretora e aporta 1000 do caixa dela: o Futuro fica em 1000, nao 2000', async () => {
      aggregate.mockResolvedValue({ _sum: { amount: null } });
      mockLedger([...transferToBroker, leg({ type: 'expense', transferGroupId: 'g2', investmentMovementId: 'm1', accountType: 'investment' })]);

      await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toMatchObject({ investmentTransfers: 1000 });
    });

    it('aporte do caixa da corretora num mes sem a transferencia nao soma nem subtrai nada', async () => {
      aggregate.mockResolvedValue({ _sum: { amount: null } });
      mockLedger([leg({ type: 'expense', transferGroupId: 'g2', investmentMovementId: 'm1', accountType: 'investment' })]);

      await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toMatchObject({ investmentTransfers: 0 });
    });

    it('resgate que volta ao caixa da corretora nao tira o dinheiro do Futuro', async () => {
      aggregate.mockResolvedValue({ _sum: { amount: null } });
      mockLedger([
        ...transferToBroker,
        leg({ type: 'expense', transferGroupId: 'g2', investmentMovementId: 'm1', accountType: 'investment' }),
        leg({ amount: '400', type: 'income', transferGroupId: 'g3', investmentMovementId: 'm2', accountType: 'investment' }),
      ]);

      await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toMatchObject({ investmentTransfers: 1000 });
    });
  });
});
