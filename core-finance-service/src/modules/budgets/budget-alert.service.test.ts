jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: { findFirst: jest.fn() },
    transaction: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import { prisma } from '../../lib/prisma';
import { notifyUser } from '../../lib/notify-user';
import { BudgetAlertService } from './budget-alert.service';

const service = new BudgetAlertService();

const BUDGET = {
  monthlyLimit: 500,
  active: true,
  category: { id: 'cat-alim', name: 'Alimentação' },
};

beforeEach(() => {
  jest.resetAllMocks();
  (notifyUser as jest.Mock).mockResolvedValue(undefined);
});

describe('BudgetAlertService.checkCreate', () => {
  it('não notifica quando não há orçamento cadastrado para a categoria/mês', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(null);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 600,
      type: 'expense',
    });

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('não notifica quando o gasto permanece dentro do limite', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '100' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 50,
      type: 'expense',
    });

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('notifica quando a transação faz o gasto ultrapassar o limite pela primeira vez', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '450' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 100,
      type: 'expense',
    });

    expect(notifyUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({
        templateKey: 'budget-exceeded',
        templateData: expect.objectContaining({
          categoryName: 'Alimentação',
          monthlyLimit: 500,
          actualSpent: 550,
          month: 5,
          year: 2026,
        }),
        idempotencyKey: 'budget-exceeded:user-1:cat-alim:2026-05',
      }),
    );
  });

  it('não notifica de novo quando o orçamento já estava estourado antes da transação', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '600' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 50,
      type: 'expense',
    });

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('ignora transações de receita', async () => {
    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 1000,
      type: 'income',
    });

    expect(prisma.budget.findFirst).not.toHaveBeenCalled();
  });

  it('ignora transações sem categoria', async () => {
    await service.checkCreate('user-1', {
      categoryId: null,
      transactionDate: new Date('2026-05-10'),
      billingMonth: null,
      amount: 1000,
      type: 'expense',
    });

    expect(prisma.budget.findFirst).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService.checkUpdate', () => {
  it('exclui a própria transação da soma antes de decidir a transição', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '400' }]);

    await service.checkUpdate(
      'user-1',
      { categoryId: 'cat-alim', transactionDate: new Date('2026-05-10'), billingMonth: null, amount: 150, type: 'expense' },
      'tx-1',
    );

    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 'tx-1' } }),
      }),
    );
    expect(notifyUser).toHaveBeenCalledWith(
      'user-1',
      expect.objectContaining({ templateKey: 'budget-exceeded' }),
    );
  });

  it('não notifica quando a atualização não muda a categoria estourada', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '600' }]);

    await service.checkUpdate(
      'user-1',
      { categoryId: 'cat-alim', transactionDate: new Date('2026-05-10'), billingMonth: null, amount: 50, type: 'expense' },
      'tx-1',
    );

    expect(notifyUser).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService.checkInserted', () => {
  const inserted = (amount: string, day: string, offsetAmount = '0') => ({
    amount, offsetAmount, categoryId: 'cat-alim', transactionDate: new Date(`2026-05-${day}`), billingMonth: null,
  });
  /** Primeira leitura: as linhas do lote. Segunda: a categoria no mês, que já inclui o lote. */
  const arrange = (batch: unknown[], month: unknown[]) => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValueOnce(batch).mockResolvedValueOnce(month);
  };

  it('agrupa por categoria/mês, notifica uma vez e não soma o lote em dobro', async () => {
    const batch = [inserted('60', '05'), inserted('60', '20')];
    arrange(batch, [{ amount: '400', offsetAmount: '0' }, ...batch]);

    await service.checkInserted('user-1', ['t1', 't2']);

    expect(notifyUser).toHaveBeenCalledTimes(1);
    expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
      templateData: expect.objectContaining({ actualSpent: 520 }),
    }));
    expect((prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where).toMatchObject({
      userId: 'user-1', id: { in: ['t1', 't2'] }, type: 'expense', excludedFromTotals: false,
    });
  });

  it('dentro do limite não notifica, mesmo que o lote contado duas vezes passasse dele', async () => {
    const batch = [inserted('260', '05')];
    arrange(batch, batch);

    await service.checkInserted('user-1', ['t1']);

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('compra já estornada não estoura o orçamento', async () => {
    const batch = [inserted('600', '05', '600')];
    arrange(batch, [{ amount: '100', offsetAmount: '0' }, ...batch]);

    await service.checkInserted('user-1', ['t1']);

    expect(notifyUser).not.toHaveBeenCalled();
  });

  it('sem linhas novas não consulta nada; sem orçamento não notifica', async () => {
    await service.checkInserted('user-1', []);
    expect(prisma.transaction.findMany).not.toHaveBeenCalled();

    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(null);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([inserted('900', '05')]);
    await service.checkInserted('user-1', ['t1']);
    expect(notifyUser).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService — orçamento definido em mês anterior', () => {
  it('o limite de setembro vale em novembro: estourar em novembro notifica', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue({ ...BUDGET, month: 9, year: 2026 });
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '450' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-11-10'),
      billingMonth: null,
      amount: 100,
      type: 'expense',
    });

    // Procura a versão vigente (do mesmo mês para trás), não só a linha de novembro.
    expect(prisma.budget.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        userId: 'user-1',
        categoryId: 'cat-alim',
        OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 11 } }],
      },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    }));
    expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
      templateKey: 'budget-exceeded',
      idempotencyKey: 'budget-exceeded:user-1:cat-alim:2026-11',
    }));
  });

  it('orçamento excluído (versão inativa) não notifica', async () => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue({ ...BUDGET, active: false });

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      transactionDate: new Date('2026-11-10'),
      billingMonth: null,
      amount: 9999,
      type: 'expense',
    });

    expect(notifyUser).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService: orçamento pelo mês da fatura', () => {
  const december = { gte: new Date(Date.UTC(2026, 11, 1)), lte: new Date(Date.UTC(2026, 11, 31, 23, 59, 59, 999)) };
  const purchase = {
    categoryId: 'cat-alim', transactionDate: new Date('2026-11-29'), billingMonth: new Date('2026-12-01'), amount: 100, type: 'expense',
  };

  beforeEach(() => {
    (prisma.budget.findFirst as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '450' }]);
  });

  const spentQuery = () => (prisma.transaction.findMany as jest.Mock).mock.calls[0][0].where;

  it.each([
    ['checkCreate', () => service.checkCreate('user-1', purchase)],
    ['checkUpdate', () => service.checkUpdate('user-1', purchase, 't1')],
  ])('%s: a compra de 29/11 na fatura de dezembro consome dezembro e o alerta usa o mês 12', async (_name, run) => {
    await run();

    expect(spentQuery().AND).toEqual([{ OR: [{ billingMonth: december }, { billingMonth: null, transactionDate: december }] }]);
    expect(spentQuery().transactionDate).toBeUndefined();
    expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
      templateData: expect.objectContaining({ month: 12, year: 2026 }),
      idempotencyKey: 'budget-exceeded:user-1:cat-alim:2026-12',
    }));
    // O orçamento procurado é o que vale em dezembro.
    const [{ where }] = (prisma.budget.findFirst as jest.Mock).mock.calls[0];
    expect(JSON.stringify(where)).toContain('12');
  });

  it('checkInserted: lê o mês da fatura do banco e soma dezembro', async () => {
    (prisma.transaction.findMany as jest.Mock)
      .mockResolvedValueOnce([{ ...purchase, amount: '100', offsetAmount: '0' }])
      .mockResolvedValueOnce([{ amount: '450', offsetAmount: '0' }, { amount: '100', offsetAmount: '0' }]);

    await service.checkInserted('user-1', ['t1']);

    const [[inserted], [month]] = (prisma.transaction.findMany as jest.Mock).mock.calls;
    expect(inserted.select).toMatchObject({ billingMonth: true, offsetAmount: true });
    expect(month.where.AND).toEqual([{ OR: [{ billingMonth: december }, { billingMonth: null, transactionDate: december }] }]);
    expect(notifyUser).toHaveBeenCalledWith('user-1', expect.objectContaining({
      templateData: expect.objectContaining({ month: 12, year: 2026, actualSpent: 550 }),
    }));
  });
});
