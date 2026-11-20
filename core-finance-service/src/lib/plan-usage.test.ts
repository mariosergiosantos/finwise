jest.mock('./prisma', () => ({
  prisma: { transaction: { count: jest.fn() }, account: { count: jest.fn() }, goal: { count: jest.fn() } },
}));

import { prisma } from './prisma';
import { countActiveAccounts, countActiveGoals, countMonthlyTransactions, startOfCurrentMonth } from './plan-usage';

const db = prisma as unknown as Record<string, { count: jest.Mock }>;

beforeEach(() => jest.resetAllMocks());

describe('startOfCurrentMonth', () => {
  it('volta para o dia 1 as 00:00, sem mexer no mes', () => {
    const start = startOfCurrentMonth(new Date(2026, 10, 14, 15, 30, 20, 500));
    expect(start).toEqual(new Date(2026, 10, 1, 0, 0, 0, 0));
  });
});

describe('contagens do plano', () => {
  it('transacoes do mes: so as lancadas neste mes e fora das transferencias', async () => {
    db.transaction.count.mockResolvedValue(7);

    expect(await countMonthlyTransactions('u1')).toBe(7);

    const where = db.transaction.count.mock.calls[0][0].where;
    expect(where).toMatchObject({ userId: 'u1', transferGroupId: null });
    expect(where.createdAt.gte).toEqual(startOfCurrentMonth());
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
