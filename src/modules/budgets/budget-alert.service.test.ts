jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: { findUnique: jest.fn() },
    transaction: { findMany: jest.fn() },
  },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUserById: jest.fn(),
}));

jest.mock('../../lib/notification-service.client', () => ({
  notificationServiceClient: { sendTransactionalEmail: jest.fn().mockResolvedValue(undefined) },
}));

import { prisma } from '../../lib/prisma';
import { getInternalUserById } from '../../lib/auth-service.client';
import { notificationServiceClient } from '../../lib/notification-service.client';
import { BudgetAlertService } from './budget-alert.service';

const service = new BudgetAlertService();

const BUDGET = {
  monthlyLimit: 500,
  category: { id: 'cat-alim', name: 'Alimentação' },
};

beforeEach(() => {
  jest.resetAllMocks();
  (getInternalUserById as jest.Mock).mockResolvedValue({ id: 'user-1', email: 'user@example.com' });
  (notificationServiceClient.sendTransactionalEmail as jest.Mock).mockResolvedValue(undefined);
});

describe('BudgetAlertService.checkCreate', () => {
  it('não notifica quando não há orçamento cadastrado para a categoria/mês', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 600,
      type: 'expense',
    });

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('não notifica quando o gasto permanece dentro do limite', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '100' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 50,
      type: 'expense',
    });

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('notifica quando a transação faz o gasto ultrapassar o limite pela primeira vez', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '450' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 100,
      type: 'expense',
    });

    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        recipient: 'user@example.com',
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
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '600' }]);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 50,
      type: 'expense',
    });

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('ignora transações de receita', async () => {
    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 1000,
      type: 'income',
    });

    expect(prisma.budget.findUnique).not.toHaveBeenCalled();
  });

  it('ignora transações sem categoria', async () => {
    await service.checkCreate('user-1', {
      categoryId: null,
      billingDate: new Date('2026-05-10'),
      amount: 1000,
      type: 'expense',
    });

    expect(prisma.budget.findUnique).not.toHaveBeenCalled();
  });

  it('não notifica quando o usuário não tem e-mail cadastrado', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '450' }]);
    (getInternalUserById as jest.Mock).mockResolvedValue(null);

    await service.checkCreate('user-1', {
      categoryId: 'cat-alim',
      billingDate: new Date('2026-05-10'),
      amount: 100,
      type: 'expense',
    });

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService.checkUpdate', () => {
  it('exclui a própria transação da soma antes de decidir a transição', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '400' }]);

    await service.checkUpdate(
      'user-1',
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-10'), amount: 150, type: 'expense' },
      'tx-1',
    );

    expect(prisma.transaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { not: 'tx-1' } }),
      }),
    );
    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({ templateKey: 'budget-exceeded' }),
    );
  });

  it('não notifica quando a atualização não muda a categoria estourada', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '600' }]);

    await service.checkUpdate(
      'user-1',
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-10'), amount: 50, type: 'expense' },
      'tx-1',
    );

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });
});

describe('BudgetAlertService.checkBulk', () => {
  it('agrupa linhas da mesma categoria/mês e notifica só uma vez', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '400' }]);

    await service.checkBulk('user-1', [
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-05'), amount: 60, type: 'expense' },
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-20'), amount: 60, type: 'expense' },
    ]);

    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledTimes(1);
    expect(notificationServiceClient.sendTransactionalEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        templateData: expect.objectContaining({ actualSpent: 520 }),
      }),
    );
  });

  it('não notifica quando o total do lote permanece dentro do limite', async () => {
    (prisma.budget.findUnique as jest.Mock).mockResolvedValue(BUDGET);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '100' }]);

    await service.checkBulk('user-1', [
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-05'), amount: 60, type: 'expense' },
    ]);

    expect(notificationServiceClient.sendTransactionalEmail).not.toHaveBeenCalled();
  });

  it('ignora linhas de receita e sem categoria ao agrupar', async () => {
    await service.checkBulk('user-1', [
      { categoryId: 'cat-alim', billingDate: new Date('2026-05-05'), amount: 60, type: 'income' },
      { categoryId: null, billingDate: new Date('2026-05-05'), amount: 60, type: 'expense' },
    ]);

    expect(prisma.budget.findUnique).not.toHaveBeenCalled();
  });
});
