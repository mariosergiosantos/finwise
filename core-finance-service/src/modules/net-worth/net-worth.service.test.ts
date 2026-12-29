jest.mock('../../lib/prisma', () => ({
  prisma: {
    account: { findMany: jest.fn() },
    investment: { findMany: jest.fn() },
    financing: { findMany: jest.fn() },
    transaction: { groupBy: jest.fn(), findMany: jest.fn(), aggregate: jest.fn() },
    investmentMovement: { findMany: jest.fn() },
    netWorthSnapshot: { findMany: jest.fn(), upsert: jest.fn(), deleteMany: jest.fn() },
    $transaction: jest.fn(),
  },
}));

import { prisma } from '../../lib/prisma';
import { NetWorthService } from './net-worth.service';

const p = prisma as unknown as Record<string, Record<string, jest.Mock>> & { $transaction: jest.Mock };
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
// 01:30 UTC de 1º de janeiro ainda é 31 de dezembro em Brasília.
const service = new NetWorthService(() => new Date('2027-01-01T01:30:00.000Z'));

beforeEach(() => {
  jest.clearAllMocks();
  for (const table of ['account', 'investment', 'financing', 'investmentMovement', 'netWorthSnapshot']) p[table].findMany.mockResolvedValue([]);
  p.transaction.groupBy.mockResolvedValue([]);
  p.transaction.findMany.mockResolvedValue([]);
  p.transaction.aggregate.mockResolvedValue({ _min: { transactionDate: null } });
  p.netWorthSnapshot.deleteMany.mockResolvedValue({ count: 0 });
  p.$transaction.mockResolvedValue([]);
});

describe('NetWorthService.history', () => {
  it('junta contas, patrimônio e gravações, no mês de Brasília', async () => {
    p.account.findMany.mockResolvedValue([
      { id: 'manual', type: 'checking', initialBalance: 100, providerBalance: null, archivedAt: null },
      { id: 'cartao', type: 'credit_card', initialBalance: 0, providerBalance: -80, archivedAt: null },
    ]);
    p.investment.findMany.mockResolvedValue([
      { id: 'cdb', status: 'active', amount: 1000, currentValue: 1100, startDate: day('2026-01-01'), updatedAt: day('2026-12-01') },
      { id: 'acao', status: 'active', amount: 50, currentValue: null, startDate: day('2026-12-01'), updatedAt: day('2026-12-01') },
    ]);
    p.financing.findMany.mockResolvedValue([{ id: 'carro', status: 'active', outstandingAmount: 400, startDate: day('2026-01-01'), updatedAt: day('2026-12-01') }]);
    p.transaction.groupBy.mockResolvedValue([
      { accountId: 'manual', type: 'income', _sum: { amount: 500 } },
      { accountId: 'manual', type: 'expense', _sum: { amount: 200 } },
      { accountId: null, type: 'expense', _sum: { amount: 9 } },
      { accountId: 'cartao', type: 'expense', _sum: { amount: null } },
    ]);
    p.transaction.findMany.mockResolvedValue([
      { accountId: 'manual', type: 'expense', amount: 200, transactionDate: day('2026-12-10') },
      { accountId: null, type: 'expense', amount: 9, transactionDate: day('2026-12-10') },
    ]);
    p.transaction.aggregate.mockResolvedValue({ _min: { transactionDate: day('2026-11-03') } });
    p.netWorthSnapshot.findMany.mockResolvedValue([
      { month: day('2026-11-01'), amount: 1050, accountId: null, investmentId: 'cdb', financingId: null },
      { month: day('2026-11-01'), amount: 450, accountId: null, investmentId: null, financingId: 'carro' },
      { month: day('2026-11-01'), amount: -60, accountId: 'cartao', investmentId: null, financingId: null },
    ]);

    const { months } = await service.history('user-1', 12);

    expect(months).toEqual([
      { month: '2026-11', accounts: 600, investments: 1050, financings: 450, creditCards: 60, total: 1140, estimated: false, current: false },
      { month: '2026-12', accounts: 400, investments: 1150, financings: 400, creditCards: 80, total: 1070, estimated: false, current: true },
    ]);
  });

  it('lê só o que é do usuário e usa o saldo inteiro da conta (status confirmado)', async () => {
    p.account.findMany.mockResolvedValue([{ id: 'a1', type: 'checking', initialBalance: 0, providerBalance: null, archivedAt: null }]);

    await service.history('user-1', 3);

    for (const table of ['account', 'investment', 'financing']) expect(p[table].findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
    expect(p.transaction.groupBy.mock.calls[0][0].where).toEqual({ userId: { in: ['user-1'] }, status: 'confirmed', accountId: { in: ['a1'] } });
    expect(p.transaction.findMany.mock.calls[0][0].where.transactionDate).toEqual({ gt: new Date('2026-10-31T23:59:59.999Z') });
  });

  it('aporte lançado depois com data de um mês já gravado entra no valor daquele mês', async () => {
    p.investment.findMany.mockResolvedValue([{ id: 'cdb', status: 'active', amount: 1500, currentValue: 1500, startDate: day('2026-01-01'), updatedAt: day('2026-12-02') }]);
    p.netWorthSnapshot.findMany.mockResolvedValue([
      { month: day('2026-11-01'), amount: 1000, capturedAt: new Date('2026-12-01T02:30:00Z'), accountId: null, investmentId: 'cdb', financingId: null },
    ]);
    const movement = { investmentId: 'cdb', occurredAt: day('2026-11-28'), createdAt: day('2026-12-02') };
    p.investmentMovement.findMany.mockResolvedValue([
      { ...movement, valueDelta: 500 },
      { ...movement, valueDelta: 70, createdAt: day('2026-11-29') }, // já estava no valor gravado
      { ...movement, valueDelta: 90, occurredAt: day('2026-12-02') }, // é de dezembro
    ]);

    const { months } = await service.history('user-1', 12);
    expect(months.map((row) => row.investments)).toEqual([1500, 1500]);
  });

  it('conta arquivada às 22h do último dia do mês (Brasília) já sai naquele mês', async () => {
    p.account.findMany.mockResolvedValue([{ id: 'a1', type: 'checking', initialBalance: 100, providerBalance: null, archivedAt: new Date('2026-12-01T01:00:00Z') }]);
    p.transaction.aggregate.mockResolvedValue({ _min: { transactionDate: day('2026-10-05') } });
    const { months } = await service.history('user-1', 12);
    expect(months.map((row) => row.accounts)).toEqual([100, 0, 0]);
  });

  it('sem histórico, devolve só o mês atual', async () => {
    const { months } = await service.history('user-1', 12);
    expect(months).toHaveLength(1);
    expect(months[0]).toMatchObject({ month: '2026-12', total: 0, current: true });
  });
});

describe('NetWorthService.captureCurrentMonth', () => {
  it('grava conta conectada, investimento e financiamento no mês de Brasília', async () => {
    p.account.findMany.mockResolvedValue([{ id: 'a1', userId: 'u1', type: 'checking', initialBalance: 0, providerBalance: 321.5 }]);
    p.investment.findMany.mockResolvedValue([{ id: 'i1', userId: 'u1', amount: 10, currentValue: 12 }, { id: 'i2', userId: 'u2', amount: 7, currentValue: null }]);
    p.financing.findMany.mockResolvedValue([{ id: 'f1', userId: 'u2', outstandingAmount: 99 }]);

    await expect(service.captureCurrentMonth()).resolves.toEqual({ captured: 4 });

    const month = day('2026-12-01');
    const calls = p.netWorthSnapshot.upsert.mock.calls.map(([args]) => args);
    expect(calls[0]).toMatchObject({ where: { accountId_month: { accountId: 'a1', month } }, update: { amount: 321.5 }, create: { userId: 'u1', accountId: 'a1', month, amount: 321.5 } });
    expect(calls[1]).toMatchObject({ where: { investmentId_month: { investmentId: 'i1', month } }, create: { amount: 12 } });
    expect(calls[2]).toMatchObject({ create: { userId: 'u2', amount: 7 } });
    expect(calls[3]).toMatchObject({ where: { financingId_month: { financingId: 'f1', month } }, create: { amount: 99 } });
  });

  it('só lê itens ativos, e conta manual fica fora', async () => {
    await service.captureCurrentMonth();

    expect(p.account.findMany.mock.calls[0][0].where).toEqual({ archivedAt: null, providerBalance: { not: null } });
    expect(p.investment.findMany.mock.calls[0][0].where).toEqual({ status: 'active' });
    expect(p.financing.findMany.mock.calls[0][0].where).toEqual({ status: 'active' });
    expect(p.$transaction).not.toHaveBeenCalled();
  });

  it('retira do mês corrente, e só dele, o item que saiu', async () => {
    await service.captureCurrentMonth();
    const { where } = p.netWorthSnapshot.deleteMany.mock.calls[0][0];
    expect(where.month).toEqual(day('2026-12-01'));
    expect(where.OR).toHaveLength(3);
  });

  it('um lote que falha não impede os outros nem a limpeza, e o erro sobe para o log', async () => {
    p.investment.findMany.mockResolvedValue(Array.from({ length: 201 }, (_, i) => ({ id: `i${i}`, userId: 'u1', amount: 1, currentValue: 1 })));
    p.$transaction.mockRejectedValueOnce(new Error('FK'));
    await expect(service.captureCurrentMonth()).rejects.toThrow('FK');
    expect(p.$transaction).toHaveBeenCalledTimes(2);
    expect(p.netWorthSnapshot.deleteMany).toHaveBeenCalled();
  });

  it('grava em lotes', async () => {
    p.investment.findMany.mockResolvedValue(Array.from({ length: 201 }, (_, i) => ({ id: `i${i}`, userId: 'u1', amount: 1, currentValue: 1 })));
    await service.captureCurrentMonth();
    expect(p.$transaction.mock.calls.map(([ops]) => ops.length)).toEqual([200, 1]);
  });
});
