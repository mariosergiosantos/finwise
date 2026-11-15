jest.mock('../lib/prisma', () => ({
  prisma: {
    investment: { findMany: jest.fn(), count: jest.fn(), create: jest.fn(), updateMany: jest.fn(), findFirst: jest.fn() },
    financing: { findMany: jest.fn(), count: jest.fn(), create: jest.fn(), updateMany: jest.fn(), findFirst: jest.fn() },
  },
}));

jest.mock('../lib/data-scope', () => ({
  ...jest.requireActual('../lib/data-scope'),
  resolveDataScope: jest.fn(),
}));

import type { DataScope } from '../lib/data-scope';
import { resolveDataScope } from '../lib/data-scope';
import { prisma } from '../lib/prisma';
import { FinancingController } from './financings/financing.controller';
import { FinancingService } from './financings/financing.service';
import { InvestmentController } from './investments/investment.controller';
import { InvestmentService } from './investments/investment.service';

const prismaMock = prisma as any;
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
const familyWhere = { OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }] };

function createReply() {
  return { status: jest.fn().mockReturnThis(), send: jest.fn().mockReturnThis() };
}

beforeEach(() => {
  jest.clearAllMocks();
  (resolveDataScope as jest.Mock).mockResolvedValue(family);
  for (const model of [prismaMock.investment, prismaMock.financing]) {
    model.findMany.mockResolvedValue([]);
    model.count.mockResolvedValue(0);
  }
});

describe('Visão familiar no wealth-service', () => {
  it('investimentos: lista e resumo usam o escopo resolvido a partir da query', async () => {
    await InvestmentController.list({ query: { scope: 'family' }, user: { sub: 'me' } } as any, createReply() as any);
    await InvestmentController.summary({ query: { scope: 'family' }, user: { sub: 'me' } } as any, createReply() as any);

    expect(resolveDataScope).toHaveBeenCalledWith('me', 'family');
    // Resgatados ficam ocultos por padrao; o escopo familiar continua vindo do resolveDataScope.
    expect(prismaMock.investment.findMany.mock.calls[0][0].where).toEqual({ ...familyWhere, status: { not: 'redeemed' } });
    expect(prismaMock.investment.findMany.mock.calls[1][0].where).toEqual({ ...familyWhere, status: 'active' });
  });

  it('financiamentos: lista e resumo usam o escopo resolvido a partir da query', async () => {
    await FinancingController.list({ query: { scope: 'family', type: 'vehicle' }, user: { sub: 'me' } } as any, createReply() as any);
    await FinancingController.summary({ query: {}, user: { sub: 'me' } } as any, createReply() as any);

    expect(resolveDataScope).toHaveBeenLastCalledWith('me', 'self');
    expect(prismaMock.financing.findMany.mock.calls[0][0].where).toEqual({ ...familyWhere, type: 'vehicle' });
  });

  it('persiste a flag de compartilhamento e a expoe na resposta', async () => {
    const service = new InvestmentService();
    prismaMock.investment.create.mockResolvedValue({ id: 'i1', amount: '10', startDate: new Date(), sharedWithFamily: true });
    prismaMock.investment.updateMany.mockResolvedValue({ count: 1 });
    prismaMock.investment.findFirst.mockResolvedValue({ id: 'i1', amount: '10', startDate: new Date() });

    const created = await service.create('me', { name: 'CDB', type: 'fixed_income', amount: 10, status: 'active', shared_with_family: true });
    const updated = await service.update('i1', 'me', { shared_with_family: false });

    expect(prismaMock.investment.create.mock.calls[0][0].data).toMatchObject({ sharedWithFamily: true });
    expect(prismaMock.investment.updateMany.mock.calls[0][0].data).toMatchObject({ sharedWithFamily: false });
    expect(created.sharedWithFamily).toBe(true);
    expect(updated).toMatchObject({ sharedWithFamily: false });

    const financingService = new FinancingService();
    prismaMock.financing.create.mockResolvedValue({ id: 'f1', totalAmount: '10', outstandingAmount: '10', monthlyPayment: '1', sharedWithFamily: true });
    const financing = await financingService.create('me', {
      name: 'Carro',
      type: 'vehicle',
      total_amount: 10,
      monthly_payment: 1,
      installments_total: 10,
      start_date: '2026-01-01',
      shared_with_family: true,
    });
    expect(prismaMock.financing.create.mock.calls[0][0].data).toMatchObject({ sharedWithFamily: true });
    expect(financing.sharedWithFamily).toBe(true);
  });
});
