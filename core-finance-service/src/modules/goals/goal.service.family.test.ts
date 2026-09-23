jest.mock('../../lib/prisma', () => ({
  prisma: {
    goal: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn(), count: jest.fn() },
    goalContribution: { groupBy: jest.fn(), findMany: jest.fn() },
    account: { findMany: jest.fn() },
    transaction: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import type { DataScope } from '../../lib/data-scope';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { prisma } from '../../lib/prisma';
import { GoalService } from './goal.service';

const service = new GoalService();
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };

function goal(overrides: Record<string, unknown>) {
  return {
    id: 'g1',
    userId: 'me',
    name: 'Meta',
    description: null,
    type: 'savings',
    targetAmount: '1000',
    startDate: new Date('2026-01-01'),
    targetDate: null,
    accountId: null,
    categoryId: null,
    color: null,
    icon: null,
    status: 'active',
    sharedWithFamily: false,
    completedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  (prisma.goalContribution.groupBy as jest.Mock).mockImplementation(async ({ where }) => (
    where.goalId.in.map((goalId: string) => ({ goalId, _sum: { amount: where.userId === 'me' ? '100' : '300' } }))
  ));
  (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
});

describe('GoalService (visão familiar)', () => {
  it('lista metas proprias e compartilhadas, calculando o progresso com o dono de cada meta', async () => {
    (prisma.goal.findMany as jest.Mock).mockResolvedValue([
      goal({ id: 'mine' }),
      goal({ id: 'theirs', userId: 'partner', sharedWithFamily: true }),
    ]);

    const result = await service.list(family, undefined, false);

    expect(prisma.goal.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }],
        status: { not: 'archived' },
      },
    }));
    expect(result.map((entry) => [entry.id, entry.currentAmount])).toEqual([['mine', 100], ['theirs', 300]]);
  });

  it('oculta o saldo da conta vinculada de outro membro quando a conta nao e compartilhada', async () => {
    (prisma.goal.findMany as jest.Mock).mockResolvedValue([
      goal({ id: 'private-account', userId: 'partner', accountId: 'acc-private', sharedWithFamily: true }),
      goal({ id: 'shared-account', userId: 'partner', accountId: 'acc-shared', sharedWithFamily: true }),
    ]);
    (prisma.account.findMany as jest.Mock).mockImplementation(async ({ where }) => {
      if (where.sharedWithFamily) {
        return [{ id: 'acc-shared' }];
      }
      return [
        { id: 'acc-private', initialBalance: '50' },
        { id: 'acc-shared', initialBalance: '70' },
      ];
    });

    const summary = await service.getSummary(family);

    const byId = Object.fromEntries(summary.goals.map((entry) => [entry.id, entry]));
    expect(byId['private-account']).not.toHaveProperty('linkedAccountBalance');
    expect(byId['shared-account'].linkedAccountBalance).toBe(70);
  });

  it('detalha meta compartilhada de outro membro com os aportes do dono', async () => {
    (prisma.goal.findFirst as jest.Mock).mockResolvedValue(goal({ id: 'theirs', userId: 'partner', sharedWithFamily: true }));
    (prisma.goalContribution.findMany as jest.Mock).mockResolvedValue([]);

    const result = await service.getById(family, 'theirs');

    expect(prisma.goal.findFirst).toHaveBeenCalledWith({
      where: { id: 'theirs', OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }] },
    });
    expect(prisma.goalContribution.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'partner', goalId: 'theirs' },
    }));
    expect(result).toMatchObject({ id: 'theirs', currentAmount: 300 });
  });

  it('persiste a flag de compartilhamento ao criar e atualizar', async () => {
    (billingFeatureGateClient.getFeatureLimit as jest.Mock).mockResolvedValue(null);
    (prisma.goal.create as jest.Mock).mockResolvedValue(goal({ sharedWithFamily: true }));
    (prisma.goal.update as jest.Mock).mockResolvedValue(goal({ sharedWithFamily: false }));

    await service.create('me', { name: 'Meta', targetAmount: 1000, sharedWithFamily: true });
    await service.update('me', 'g1', { sharedWithFamily: false });

    expect(prisma.goal.create).toHaveBeenCalledWith({ data: expect.objectContaining({ sharedWithFamily: true }) });
    expect(prisma.goal.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ sharedWithFamily: false }),
    }));
  });
});
