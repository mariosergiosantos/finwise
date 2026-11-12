jest.mock('../../lib/prisma', () => ({
  prisma: {
    transaction: { findMany: jest.fn(), count: jest.fn() },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: { getFeatureLimit: jest.fn() },
}));

jest.mock('../categories/category.service', () => ({
  CategoryService: jest.fn().mockImplementation(() => ({ findAll: jest.fn() })),
}));

jest.mock('../invoices/invoice.parser.service', () => ({
  InvoiceParserService: jest.fn().mockImplementation(() => ({ parse: jest.fn() })),
}));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { TransactionService } from './transaction.service';

const service = new TransactionService();
const member: DataScope = { requesterId: 'me', mode: 'member', sharedOwnerIds: ['partner'], includeOwn: false };
const memberWhere = { userId: { in: ['partner'] }, account: { sharedWithFamily: true } };

beforeEach(() => {
  jest.resetAllMocks();
  (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
  (prisma.transaction.count as jest.Mock).mockResolvedValue(0);
});

describe('TransactionService (visão familiar)', () => {
  it('lista e resume apenas transacoes de contas compartilhadas do membro, mantendo os filtros', async () => {
    const filters = { page: 1, limit: 20, scope: 'self' as const, month: 9, year: 2026, type: 'expense' as const };

    await service.list(member, filters);
    await service.summary(member, filters);

    for (const [args] of (prisma.transaction.findMany as jest.Mock).mock.calls) {
      expect(args.where).toMatchObject({ ...memberWhere, type: 'expense' });
    }
  });

  it('aplica o escopo nas estatisticas do mes e nas transacoes para analise, expondo o dono', async () => {
    (prisma.transaction.findMany as jest.Mock)
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{
        id: 't1',
        userId: 'partner',
        description: 'Mercado',
        amount: '10',
        type: 'expense',
        category: null,
        subCategory: null,
        transactionDate: new Date(),
        status: 'confirmed',
      }]);

    await service.stats(member);
    const analytics = await service.getAnalytics(member);

    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject(memberWhere);
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[1][0].where).toEqual({ ...memberWhere, excludedFromTotals: false });
    expect(analytics.data[0]).toMatchObject({ id: 't1', userId: 'partner' });
  });
});
