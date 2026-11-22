jest.mock('./prisma', () => ({
  prisma: { transaction: { count: jest.fn() }, account: { count: jest.fn() }, goal: { count: jest.fn() } },
}));

import { prisma } from './prisma';
import {
  countActiveAccounts,
  countActiveGoals,
  countMonthlyTransactions,
  countsTowardMonthlyQuota,
  countTransactionsInMonth,
  startOfCurrentMonth,
  yearMonthOfDate,
} from './plan-usage';

const db = prisma as unknown as Record<string, { count: jest.Mock }>;

beforeEach(() => jest.resetAllMocks());

describe('startOfCurrentMonth', () => {
  it('volta para o dia 1 as 00:00, sem mexer no mes', () => {
    const start = startOfCurrentMonth(new Date(2026, 10, 14, 15, 30, 20, 500));
    expect(start).toEqual(new Date(2026, 10, 1, 0, 0, 0, 0));
  });
});

describe('yearMonthOfDate', () => {
  it('le ano e mes (1-12) do YYYY-MM-DD, sem fuso', () => {
    expect(yearMonthOfDate('2026-05-10')).toEqual({ year: 2026, month: 5 });
    expect(yearMonthOfDate('2026-12-31')).toEqual({ year: 2026, month: 12 });
    expect(yearMonthOfDate('2026-01-01T23:59:00.000Z')).toEqual({ year: 2026, month: 1 });
  });
});

describe('countTransactionsInMonth', () => {
  it('conta so o que a pessoa lancou naquele mes: manual, fora de transferencia e de ajuste', async () => {
    db.transaction.count.mockResolvedValue(4);

    expect(await countTransactionsInMonth('u1', { year: 2026, month: 5 })).toBe(4);

    const where = db.transaction.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', source: 'manual', transferGroupId: null });
    expect(where.transactionDate).toEqual({ gte: new Date(Date.UTC(2026, 4, 1)), lt: new Date(Date.UTC(2026, 5, 1)) });
  });

  it('dezembro fecha em janeiro do ano seguinte', async () => {
    db.transaction.count.mockResolvedValue(0);

    await countTransactionsInMonth('u1', { year: 2026, month: 12 });

    expect(db.transaction.count.mock.calls[0][0].where.transactionDate).toEqual({
      gte: new Date(Date.UTC(2026, 11, 1)),
      lt: new Date(Date.UTC(2027, 0, 1)),
    });
  });
});

describe('contagens do plano', () => {
  it('transacoes do mes: so as lancadas neste mes e fora das transferencias', async () => {
    db.transaction.count.mockResolvedValue(7);

    expect(await countMonthlyTransactions('u1')).toBe(7);

    const where = db.transaction.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', transferGroupId: null });
    // Pela data da transacao (nao pela de criacao): o historico que um sync traz de uma vez nao pode
    // estourar a cota do mes em que foi gravado.
    expect(where.createdAt).toBeUndefined();
    const now = new Date();
    expect(where.transactionDate).toEqual({
      gte: new Date(Date.UTC(now.getFullYear(), now.getMonth(), 1)),
      lt: new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 1)),
    });
  });

  it('contas: nao conta as arquivadas', async () => {
    db.account.count.mockResolvedValue(2);

    expect(await countActiveAccounts('u1')).toBe(2);
    expect(db.account.count).toHaveBeenCalledWith({ where: { userId: 'u1', archivedAt: null } });
  });

  it('metas: so as ativas', async () => {
    db.goal.count.mockResolvedValue(1);

    expect(await countActiveGoals('u1')).toBe(1);
    expect(db.goal.count).toHaveBeenCalledWith({ where: { userId: 'u1', status: 'active' } });
  });
});

describe('transacoes do mes e ajuste de saldo', () => {
  // O ajuste de saldo nao e um lancamento da pessoa: consumi-lo faria "informar o saldo" gastar
  // a cota do plano gratuito (50 por mes).
  it('nao conta o ajuste de saldo, mas conta as que nao tem motivo de exclusao', async () => {
    db.transaction.count.mockResolvedValue(3);

    await countMonthlyTransactions('u1');

    // `not` sozinho tiraria tambem as linhas com motivo NULL (a maioria), por isso o OR explicito.
    expect(db.transaction.count.mock.calls[0][0].where.OR).toEqual([
      { exclusionReason: null },
      { exclusionReason: { not: 'balance_adjustment' } },
    ]);
  });
});

describe('historico do banco desconectado (IMP-06)', () => {
  // Ao desconectar mantendo os dados, as transacoes do banco viram `manual` (para poder editar e
  // apagar), mas guardam o `externalId` do provedor. Elas nao sao lancamento da pessoa.
  it('nao conta linhas com externalId (vieram do banco)', async () => {
    db.transaction.count.mockResolvedValue(0);

    await countTransactionsInMonth('u1', { year: 2026, month: 5 });

    expect(db.transaction.count.mock.calls[0][0].where).toMatchObject({ externalId: null });
  });

  it('countsTowardMonthlyQuota segue a mesma regra do contador', () => {
    const manual = { source: 'manual', transferGroupId: null, exclusionReason: null, externalId: null };

    expect(countsTowardMonthlyQuota(manual)).toBe(true);
    expect(countsTowardMonthlyQuota({ ...manual, externalId: 'pluggy-1' })).toBe(false);
    expect(countsTowardMonthlyQuota({ ...manual, source: 'open_finance' })).toBe(false);
    expect(countsTowardMonthlyQuota({ ...manual, transferGroupId: 'g1' })).toBe(false);
    expect(countsTowardMonthlyQuota({ ...manual, exclusionReason: 'balance_adjustment' })).toBe(false);
    expect(countsTowardMonthlyQuota({ ...manual, exclusionReason: 'manual' })).toBe(true);
  });
});
