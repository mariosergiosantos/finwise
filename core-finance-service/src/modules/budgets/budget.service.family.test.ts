jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: { findMany: jest.fn(), findFirst: jest.fn(), count: jest.fn(), upsert: jest.fn() },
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
  it('lista os próprios e os compartilhados dos outros membros, escolhendo a versão vigente antes de aplicar a visibilidade', async () => {
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([
      { userId: 'me', categoryId: 'c1', month: 9, year: 2026, active: true, sharedWithFamily: false, monthlyLimit: '300', category: { id: 'c1', name: 'Mercado' } },
      { userId: 'partner', categoryId: 'c2', month: 9, year: 2026, active: true, sharedWithFamily: true, monthlyLimit: '200', category: { id: 'c2', name: 'Lazer' } },
      { userId: 'partner', categoryId: 'c3', month: 9, year: 2026, active: true, sharedWithFamily: false, monthlyLimit: '100', category: { id: 'c3', name: 'Saúde' } },
    ]);

    const result = await service.list(family);

    expect((prisma.budget.findMany as jest.Mock).mock.calls[0][0].where.userId).toEqual({ in: ['me', 'partner'] });
    expect(result.map((b) => b.category?.name)).toEqual(['Lazer', 'Mercado']);
  });

  it('grava a flag de compartilhamento no create e so a altera no update quando informada', async () => {
    (prisma.category.count as jest.Mock).mockResolvedValue(1);
    (prisma.budget.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b1', monthlyLimit: '500', category: null });

    await service.upsert('me', { categoryId: 'c1', monthlyLimit: 500, month: 9, year: 2026, sharedWithFamily: true });
    await service.upsert('me', { categoryId: 'c1', monthlyLimit: 600, month: 9, year: 2026 });

    const [first, second] = (prisma.budget.upsert as jest.Mock).mock.calls.map(([args]) => args);
    expect(first.create).toMatchObject({ sharedWithFamily: true });
    expect(first.update).toEqual({ monthlyLimit: 500, active: true, sharedWithFamily: true });
    expect(second.create).toMatchObject({ sharedWithFamily: false });
    expect(second.update).toEqual({ monthlyLimit: 600, active: true });
  });
});
