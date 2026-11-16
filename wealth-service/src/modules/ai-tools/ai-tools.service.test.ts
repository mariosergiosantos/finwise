jest.mock('../../lib/prisma', () => ({
  prisma: { investment: { findMany: jest.fn() }, financing: { findMany: jest.fn() } },
}));
jest.mock('../financings/financing.service', () => ({ financingService: { summary: jest.fn() } }));
jest.mock('../investments/investment.service', () => ({ investmentService: { summary: jest.fn() } }));

import type { DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { WealthAiToolsService, aiText, wealthAiToolsService } from './ai-tools.service';

const db = prisma as unknown as { investment: { findMany: jest.Mock }; financing: { findMany: jest.Mock } };
const deps = { investments: { summary: jest.fn() }, financings: { summary: jest.fn() } };
const service = new WealthAiToolsService(deps as never);

const self: DataScope = { requesterId: 'me', mode: 'self', sharedOwnerIds: [], includeOwn: true };
const family: DataScope = { requesterId: 'me', mode: 'family', sharedOwnerIds: ['partner'], includeOwn: true };
const familyWhere = { OR: [{ userId: 'me' }, { userId: { in: ['partner'] }, sharedWithFamily: true }] };

beforeEach(() => jest.resetAllMocks());

describe('aiText', () => {
  it('mascara dados pessoais, remove controles e trunca', () => {
    expect(aiText('Conta 123.456.789-09 a@b.com 12345678901 12.345.678/0001-90')).toBe('Conta [CPF] [EMAIL] [NUM_CONTA] [CNPJ]');
    expect(aiText('a\nb\tc')).toBe('a b c');
    expect(aiText('x'.repeat(100))).toHaveLength(60);
    expect(aiText(undefined)).toBe('');
  });

  it('o singleton usa as dependências reais (mockadas aqui)', () => {
    expect(wealthAiToolsService).toBeInstanceOf(WealthAiToolsService);
    expect(new WealthAiToolsService()).toBeInstanceOf(WealthAiToolsService);
  });
});

describe('investments', () => {
  const summary = {
    totalInvested: 1000,
    totalCurrentValue: 1200,
    totalReturns: 200,
    returnPercentage: 20,
    byType: { fixed_income: { invested: 300, current: 300 }, funds: { invested: 700.004, current: 900.126 } },
    byInstitution: { Nubank: { invested: 1000, current: 1200 } },
    count: 12,
  };

  const holding = (over: Record<string, unknown> = {}) => ({
    userId: 'me',
    name: 'CDB Banco X',
    type: 'fixed_income',
    institution: 'Banco X',
    amount: '1000',
    currentValue: '1100.50',
    startDate: new Date('2025-01-10T00:00:00Z'),
    endDate: new Date('2027-01-10T00:00:00Z'),
    rate: '12.5',
    rateType: 'fixed',
    ...over,
  });

  it('usa só os ativos do escopo e calcula alocação e rentabilidade no código', async () => {
    deps.investments.summary.mockResolvedValue(summary);
    db.investment.findMany.mockResolvedValue([holding(), holding({ name: 'Fundo', institution: null, currentValue: null, rate: null, rateType: null, endDate: null, amount: '0' })]);

    const result = await service.investments(self, { groupBy: 'type' } as never);

    expect(deps.investments.summary).toHaveBeenCalledWith(self);
    expect(db.investment.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: 'me', status: 'active' }, orderBy: { currentValue: 'desc' }, take: 10 });
    expect(result.totals).toEqual({ invested: 1000, currentValue: 1200, returns: 200, returnPercent: 20, count: 12 });
    expect(result.allocation).toEqual([
      { name: 'funds', invested: 700, current: 900.13, percentOfPortfolio: 75 },
      { name: 'fixed_income', invested: 300, current: 300, percentOfPortfolio: 25 },
    ]);
    expect(result.holdings.truncated).toBe(true);
    expect(result.holdings.items[0]).toMatchObject({ name: 'CDB Banco X', invested: 1000, current: 1100.5, returns: 100.5, returnPercent: 10.05, maturityDate: '2027-01-10', rate: 12.5, rateType: 'fixed' });
    expect(result.holdings.items[0]).not.toHaveProperty('owner');
    expect(result.holdings.items[1]).toMatchObject({ institution: null, returnPercent: 0, rate: null, rateType: null, maturityDate: null });
  });

  it('agrupa por instituição, trata carteira vazia e rotula o dono na visão familiar', async () => {
    deps.investments.summary.mockResolvedValue({ ...summary, totalCurrentValue: 0, count: 1 });
    db.investment.findMany.mockResolvedValue([holding({ userId: 'partner' }), holding({ userId: 'outro' })]);

    const result = await service.investments(family, { groupBy: 'institution' } as never);

    expect(db.investment.findMany.mock.calls[0][0].where).toEqual({ ...familyWhere, status: 'active' });
    expect(result.scopeMode).toBe('family');
    expect(result.allocation).toEqual([{ name: 'Nubank', invested: 1000, current: 1200, percentOfPortfolio: 0 }]);
    expect(result.holdings.items.map((item) => item.owner)).toEqual(['membro 1', 'membro']);
    expect(result.holdings.truncated).toBe(false);
  });
});

describe('financings', () => {
  const summary = { totalDebt: 90000, totalMonthlyPayment: 1500, totalOriginalAmount: 120000, totalPaid: 30000, totalInstallmentsRemaining: 60, count: 1 };

  const row = (over: Record<string, unknown> = {}) => ({
    userId: 'me',
    name: 'Apartamento',
    type: 'real_estate',
    institution: 'Caixa',
    totalAmount: '120000',
    outstandingAmount: '90000',
    monthlyPayment: '1500',
    interestRate: '9.5',
    installmentsTotal: 80,
    installmentsPaid: 20,
    startDate: new Date('2024-01-05T00:00:00Z'),
    endDate: new Date('2030-09-05T00:00:00Z'),
    status: 'active',
    ...over,
  });

  it('filtra por status e escopo e calcula progresso das parcelas', async () => {
    deps.financings.summary.mockResolvedValue(summary);
    db.financing.findMany.mockResolvedValue([row()]);

    const result = await service.financings(self, { status: 'active' } as never);

    expect(db.financing.findMany.mock.calls[0][0]).toMatchObject({ where: { userId: 'me', status: 'active' }, orderBy: { outstandingAmount: 'desc' }, take: 25 });
    expect(result.totals).toEqual({ totalDebt: 90000, monthlyPayments: 1500, originalAmount: 120000, totalPaid: 30000, installmentsRemaining: 60, activeCount: 1 });
    expect(result.financings[0]).toMatchObject({
      name: 'Apartamento',
      outstandingAmount: 90000,
      interestRate: 9.5,
      installments: { total: 80, paid: 20, remaining: 60 },
      percentPaid: 25,
      endDate: '2030-09-05',
    });
    expect(result.financings[0]).not.toHaveProperty('owner');
  });

  it('trata campos opcionais e parcelas inconsistentes; na visão familiar rotula o dono', async () => {
    deps.financings.summary.mockResolvedValue(summary);
    db.financing.findMany.mockResolvedValue([
      row({ userId: 'partner', institution: null, interestRate: null, endDate: null, installmentsTotal: 0, installmentsPaid: 3, status: 'paid_off' }),
    ]);

    const result = await service.financings(family, { status: 'paid_off' } as never);

    expect(db.financing.findMany.mock.calls[0][0].where).toEqual({ ...familyWhere, status: 'paid_off' });
    expect(result.financings[0]).toMatchObject({
      institution: null,
      interestRate: null,
      endDate: null,
      installments: { total: 0, paid: 3, remaining: 0 },
      percentPaid: 0,
      owner: 'membro 1',
    });
  });
});
