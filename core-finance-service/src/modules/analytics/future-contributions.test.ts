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

describe('findFutureContributions', () => {
  it('soma aportes em metas e o líquido das transferências para contas de investimento', async () => {
    aggregate.mockResolvedValue({ _sum: { amount: '350.5' } });
    findMany.mockResolvedValue([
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
      account: { type: 'investment' },
      transactionDate: { gte: start, lte: end },
    });
  });

  it('resgate maior que os aportes do mês não deixa a fatia negativa', async () => {
    aggregate.mockResolvedValue({ _sum: { amount: null } });
    findMany.mockResolvedValue([{ amount: '500', type: 'expense' }]);

    await expect(findFutureContributions(selfScope('me'), start, end)).resolves.toEqual({
      goalContributions: 0,
      investmentTransfers: 0,
    });
  });

  it('na visão familiar usa metas compartilhadas e contas compartilhadas dos outros membros', async () => {
    const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
    aggregate.mockResolvedValue({ _sum: { amount: null } });
    findMany.mockResolvedValue([]);

    await findFutureContributions(family, start, end);

    expect(aggregate.mock.calls[0][0].where.goal).toEqual({
      OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }],
    });
    expect(findMany.mock.calls[0][0].where).toMatchObject({
      OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, account: { sharedWithFamily: true } }],
      account: { type: 'investment' },
    });
  });
});
