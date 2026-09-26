jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: { findMany: jest.fn(), findUnique: jest.fn(), count: jest.fn(), upsert: jest.fn() },
    category: { count: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { BudgetService } from './budget.service';

const service = new BudgetService();
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };

beforeEach(() => jest.resetAllMocks());

describe('BudgetService (visão familiar)', () => {
  it('lista orçamentos proprios e os compartilhados dos outros membros', async () => {
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);

    await service.list(family);

    expect(prisma.budget.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }] },
    }));
  });

  it('grava a flag de compartilhamento no create e so a altera no update quando informada', async () => {
    (prisma.category.count as jest.Mock).mockResolvedValue(1);
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue({ id: 'b1' });
    (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b1', monthlyLimit: '500', category: null });

    await service.upsert('me', { categoryId: 'c1', monthlyLimit: 500, month: 9, year: 2026, sharedWithFamily: true });
    await service.upsert('me', { categoryId: 'c1', monthlyLimit: 600, month: 9, year: 2026 });

    const [first, second] = (prisma.budget.upsert as jest.Mock).mock.calls.map(([args]) => args);
    expect(first.create).toMatchObject({ sharedWithFamily: true });
    expect(first.update).toEqual({ monthlyLimit: 500, sharedWithFamily: true });
    expect(second.create).toMatchObject({ sharedWithFamily: false });
    expect(second.update).toEqual({ monthlyLimit: 600 });
  });
});
