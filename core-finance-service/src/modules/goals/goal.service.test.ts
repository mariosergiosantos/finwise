jest.mock('../../lib/prisma', () => ({
  prisma: {
    goal: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    goalContribution: {
      groupBy: jest.fn(),
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      delete: jest.fn(),
    },
    account: {
      findMany: jest.fn(),
    },
    transaction: {
      findMany: jest.fn(),
      create: jest.fn(),
      deleteMany: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../lib/account-ownership', () => ({
  assertAccountsOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../lib/category-ownership', () => ({
  assertCategoryOwnedBy: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    getFeatureLimit: jest.fn(),
  },
}));

jest.mock('../../lib/notify-user', () => ({
  notifyUser: jest.fn().mockResolvedValue(undefined),
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { assertAccountsOwnedBy } from '../../lib/account-ownership';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { notifyUser } from '../../lib/notify-user';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { GoalService } from './goal.service';

const service = new GoalService();
const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;

const now = new Date('2026-09-10T12:00:00Z');

function baseGoal(overrides: Record<string, unknown> = {}) {
  return {
    id: 'g1',
    userId: 'user-1',
    name: 'Reserva de emergencia',
    description: null,
    type: 'savings',
    targetAmount: '10000',
    startDate: new Date('2026-01-01'),
    targetDate: new Date('2026-12-31'),
    accountId: null,
    categoryId: null,
    color: null,
    icon: null,
    status: 'active',
    completedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('GoalService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([]);
    (prisma.account.findMany as jest.Mock).mockResolvedValue([]);
    (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);
    // O lote ($transaction) executa as operacoes ja montadas e devolve os resultados na ordem.
    (prisma.$transaction as jest.Mock).mockImplementation(async (ops: Array<Promise<unknown>>) => Promise.all(ops));
    (prisma.transaction.create as jest.Mock).mockResolvedValue({});
    (prisma.transaction.deleteMany as jest.Mock).mockResolvedValue({ count: 0 });
    (notifyUser as jest.Mock).mockResolvedValue(undefined);
  });

  describe('list', () => {
    it('escopa por userId e exclui metas arquivadas por padrao', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([]);

      await service.list('user-1', undefined, false);

      expect(prisma.goal.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', status: { not: 'archived' } },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('inclui metas arquivadas quando includeArchived=true', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([]);

      await service.list('user-1', undefined, true);

      expect(prisma.goal.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('filtra por status quando informado, ignorando includeArchived', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([]);

      await service.list('user-1', 'completed', true);

      expect(prisma.goal.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', status: 'completed' },
        orderBy: { createdAt: 'desc' },
      });
    });

    it('calcula progresso manual somando contribuicoes e converte targetAmount para number', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([baseGoal()]);
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '4000' } },
      ]);

      const [result] = await service.list('user-1', undefined, false);

      expect(prisma.goalContribution.groupBy).toHaveBeenCalledWith({
        by: ['goalId'],
        where: { userId: 'user-1', goalId: { in: ['g1'] } },
        _sum: { amount: true },
      });
      expect(result.targetAmount).toBe(10000);
      expect(typeof result.targetAmount).toBe('number');
      expect(result.currentAmount).toBe(4000);
      expect(result.percentage).toBe(40);
      expect(result.remainingAmount).toBe(6000);
    });

    it('nao consulta contribuicoes quando nao ha metas manuais na lista', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ id: 'g2', type: 'spending_limit', categoryId: 'cat-1' }),
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([]);

      await service.list('user-1', undefined, false);

      expect(prisma.goalContribution.groupBy).not.toHaveBeenCalled();
    });

    it('calcula progresso derivado (spending_limit) somando despesas confirmadas filtradas por categoria', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ id: 'g2', type: 'spending_limit', targetAmount: '500', categoryId: 'cat-1', accountId: null }),
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { amount: '200' },
        { amount: '150' },
      ]);

      const [result] = await service.list('user-1', undefined, false);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          type: 'expense',
          status: 'confirmed',
          excludedFromTotals: false,
          transactionDate: { gte: expect.any(Date), lte: expect.any(Date) },
          categoryId: 'cat-1',
        },
        select: { amount: true },
      });
      expect(result.currentAmount).toBe(350);
    });

    it('calcula progresso derivado (income) somando receitas confirmadas filtradas por conta', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ id: 'g3', type: 'income', targetAmount: '1000', categoryId: null, accountId: 'acc-1', targetDate: null }),
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([{ amount: '300' }]);
      (prisma.account.findMany as jest.Mock).mockResolvedValue([]);

      const [result] = await service.list('user-1', undefined, false);

      expect(prisma.transaction.findMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          type: 'income',
          status: 'confirmed',
          excludedFromTotals: false,
          transactionDate: { gte: expect.any(Date), lte: expect.any(Date) },
          accountId: 'acc-1',
        },
        select: { amount: true },
      });
      expect(result.currentAmount).toBe(300);
    });

    it('expoe linkedAccountBalance quando meta manual tem conta vinculada', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ accountId: 'acc-1' }),
      ]);
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([]);
      (prisma.account.findMany as jest.Mock).mockResolvedValue([
        { id: 'acc-1', initialBalance: '100' },
      ]);
      (prisma.transaction.findMany as jest.Mock).mockResolvedValue([
        { accountId: 'acc-1', type: 'income', amount: '50' },
        { accountId: 'acc-1', type: 'expense', amount: '20' },
      ]);

      const [result] = await service.list('user-1', undefined, false);

      expect(prisma.account.findMany).toHaveBeenCalledWith({ where: { userId: 'user-1', id: { in: ['acc-1'] } } });
      expect(result.linkedAccountBalance).toBe(130);
    });

    it('nao expoe linkedAccountBalance quando meta nao tem conta vinculada', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([baseGoal({ accountId: null })]);

      const [result] = await service.list('user-1', undefined, false);

      expect(result.linkedAccountBalance).toBeUndefined();
      expect(prisma.account.findMany).not.toHaveBeenCalled();
    });

    it('retorna percentage 0 quando targetAmount e zero', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([baseGoal({ targetAmount: '0' })]);

      const [result] = await service.list('user-1', undefined, false);

      expect(result.percentage).toBe(0);
    });

    it('marca isOverdue quando meta ativa passou do prazo', async () => {
      jest.useFakeTimers().setSystemTime(now);
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ targetDate: new Date('2026-01-01'), status: 'active' }),
      ]);

      const [result] = await service.list('user-1', undefined, false);

      expect(result.isOverdue).toBe(true);
      expect(result.daysRemaining).toBeLessThan(0);
      jest.useRealTimers();
    });

    it('nao marca isOverdue quando meta ja concluida, mesmo com prazo vencido', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ targetDate: new Date('2020-01-01'), status: 'completed' }),
      ]);

      const [result] = await service.list('user-1', undefined, false);

      expect(result.isOverdue).toBe(false);
    });

    it('retorna daysRemaining nulo quando meta nao tem prazo', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([baseGoal({ targetDate: null })]);

      const [result] = await service.list('user-1', undefined, false);

      expect(result.daysRemaining).toBeNull();
      expect(result.isOverdue).toBe(false);
    });
  });

  describe('getSummary', () => {
    it('agrega contagens e totais apenas das metas ativas, excluindo arquivadas', async () => {
      (prisma.goal.findMany as jest.Mock).mockResolvedValue([
        baseGoal({ id: 'g1', status: 'active', targetAmount: '1000' }),
        baseGoal({ id: 'g2', status: 'completed', targetAmount: '500' }),
      ]);
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '400' } },
      ]);

      const result = await service.getSummary('user-1');

      expect(prisma.goal.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', status: { not: 'archived' } },
        orderBy: { createdAt: 'desc' },
      });
      expect(result.totalGoals).toBe(2);
      expect(result.activeCount).toBe(1);
      expect(result.completedCount).toBe(1);
      expect(result.totalCurrentAmount).toBe(400);
      expect(result.totalTargetAmount).toBe(1000);
    });
  });

  describe('getById', () => {
    it('retorna notFound quando meta nao existe', async () => {
      (prisma.goal.findFirst as jest.Mock).mockResolvedValue(null);

      const result = await service.getById('user-1', 'g1');

      expect(result).toEqual({ notFound: true });
    });

    it('retorna meta com progresso e contribuicoes ordenadas', async () => {
      (prisma.goal.findFirst as jest.Mock).mockResolvedValue(baseGoal());
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '1000' } },
      ]);
      (prisma.goalContribution.findMany as jest.Mock).mockResolvedValue([
        { id: 'c1', userId: 'user-1', goalId: 'g1', amount: '1000', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date() },
      ]);

      const result = await service.getById('user-1', 'g1');

      expect(prisma.goal.findFirst).toHaveBeenCalledWith({ where: { id: 'g1', userId: 'user-1' } });
      expect(prisma.goalContribution.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1', goalId: 'g1' },
        orderBy: { contributedAt: 'desc' },
      });
      if ('notFound' in result) throw new Error('nao deveria ser notFound');
      expect(result.currentAmount).toBe(1000);
      expect(result.contributions).toHaveLength(1);
      expect(result.contributions[0].amount).toBe(1000);
    });
  });

  describe('create', () => {
    it('valida a posse da categoria informada antes de criar', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.goal.create as jest.Mock).mockResolvedValue(baseGoal());

      await service.create('user-1', { name: 'X', targetAmount: 100, categoryId: 'cat-1' });

      expect(assertCategoryOwnedBy).toHaveBeenCalledWith('user-1', ['cat-1']);
    });

    it('propaga o erro 400 quando a categoria pertence a outro usuario', async () => {
      (assertCategoryOwnedBy as jest.Mock).mockRejectedValueOnce(
        Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 }),
      );

      await expect(
        service.create('user-1', { name: 'X', targetAmount: 100, categoryId: 'categoria-de-outro' }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.goal.create).not.toHaveBeenCalled();
    });

    it('cria meta quando limite nao definido (ilimitado)', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.goal.create as jest.Mock).mockResolvedValue(baseGoal());

      const result = await service.create('user-1', { name: 'Reserva de emergencia', targetAmount: 10000 });

      expect(prisma.goal.count).not.toHaveBeenCalled();
      expect(prisma.goal.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          name: 'Reserva de emergencia',
          sharedWithFamily: false,
          description: null,
          type: 'savings',
          targetAmount: 10000,
          targetDate: null,
          accountId: null,
          categoryId: null,
          color: null,
          icon: null,
        },
      });
      expect(result).toMatchObject({ name: 'Reserva de emergencia' });
    });

    it('inclui startDate no payload quando informada', async () => {
      getFeatureLimit.mockResolvedValue(null);
      (prisma.goal.create as jest.Mock).mockResolvedValue(baseGoal());

      const startDate = new Date('2026-02-01');
      await service.create('user-1', { name: 'X', targetAmount: 100, startDate });

      expect(prisma.goal.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ startDate }),
      });
    });

    it('retorna limitReached quando contagem de metas ativas atinge o limite do plano', async () => {
      getFeatureLimit.mockResolvedValue(2);
      (prisma.goal.count as jest.Mock).mockResolvedValue(2);

      const result = await service.create('user-1', { name: 'X', targetAmount: 100 });

      expect(prisma.goal.count).toHaveBeenCalledWith({ where: { userId: 'user-1', status: 'active' } });
      expect(result).toEqual({ limitReached: true, current: 2, limit: 2, featureKey: expect.any(String) });
      expect(prisma.goal.create).not.toHaveBeenCalled();
    });

    it('cria meta quando contagem abaixo do limite', async () => {
      getFeatureLimit.mockResolvedValue(5);
      (prisma.goal.count as jest.Mock).mockResolvedValue(1);
      (prisma.goal.create as jest.Mock).mockResolvedValue(baseGoal());

      const result = await service.create('user-1', { name: 'X', targetAmount: 100 });

      expect(prisma.goal.create).toHaveBeenCalled();
      expect(result).toMatchObject({ name: 'Reserva de emergencia' });
    });
  });

  describe('update', () => {
    it('valida a posse da categoria informada antes de atualizar', async () => {
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal());

      await service.update('user-1', 'g1', { categoryId: 'cat-1' });

      expect(assertCategoryOwnedBy).toHaveBeenCalledWith('user-1', ['cat-1']);
    });

    it('propaga o erro 400 quando a categoria pertence a outro usuario', async () => {
      (assertCategoryOwnedBy as jest.Mock).mockRejectedValueOnce(
        Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 }),
      );

      await expect(
        service.update('user-1', 'g1', { categoryId: 'categoria-de-outro' }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.goal.update).not.toHaveBeenCalled();
    });

    it('atualiza todos os campos quando fornecidos', async () => {
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal());

      const startDate = new Date('2026-01-05');
      const targetDate = new Date('2026-11-30');

      await service.update('user-1', 'g1', {
        name: 'Novo nome',
        description: 'desc',
        type: 'debt_payoff',
        targetAmount: 5000,
        startDate,
        targetDate,
        accountId: 'acc-1',
        categoryId: 'cat-1',
        color: '#fff',
        icon: '🎯',
      });

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: {
          name: 'Novo nome',
          description: 'desc',
          type: 'debt_payoff',
          targetAmount: 5000,
          startDate,
          targetDate,
          accountId: 'acc-1',
          categoryId: 'cat-1',
          color: '#fff',
          icon: '🎯',
        },
      });
    });

    it('atualiza parcialmente quando so um campo e informado', async () => {
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ name: 'So nome' }));

      const result = await service.update('user-1', 'g1', { name: 'So nome' });

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { name: 'So nome' },
      });
      expect(result).toMatchObject({ name: 'So nome' });
    });

    it('retorna notFound quando Prisma lanca P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.goal.update as jest.Mock).mockRejectedValue(err);

      const result = await service.update('user-1', 'g1', { name: 'X' });

      expect(result).toEqual({ notFound: true });
    });

    it('relanca outros erros', async () => {
      (prisma.goal.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.update('user-1', 'g1', { name: 'X' })).rejects.toThrow('db down');
    });
  });

  describe('complete', () => {
    it('conclui meta manualmente definindo completedAt e envia e-mail de meta atingida', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'active' }));
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ status: 'completed', completedAt: new Date() }));

      const result = await service.complete('user-1', 'g1');

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { status: 'completed', completedAt: expect.any(Date) },
      });
      expect(result).toMatchObject({ status: 'completed' });
      expect(notifyUser).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          templateKey: 'goal-reached',
          idempotencyKey: 'goal-reached:user-1:g1',
        }),
      );
    });

    it('nao envia e-mail ao completar uma meta que ja estava concluida', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'completed' }));
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ status: 'completed' }));

      await service.complete('user-1', 'g1');

      expect(notifyUser).not.toHaveBeenCalled();
    });

    it('retorna notFound quando a meta nao existe', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.complete('user-1', 'g1');

      expect(result).toEqual({ notFound: true });
      expect(prisma.goal.update).not.toHaveBeenCalled();
    });

    it('retorna notFound quando Prisma lanca P2025 na atualizacao (corrida)', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'active' }));
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.goal.update as jest.Mock).mockRejectedValue(err);
      expect(await service.complete('user-1', 'g1')).toEqual({ notFound: true });
    });

    it('relanca outros erros', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'active' }));
      (prisma.goal.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.complete('user-1', 'g1')).rejects.toThrow('db down');
    });
  });

  describe('archive/unarchive', () => {
    it('arquiva meta definindo status archived', async () => {
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ status: 'archived' }));

      await service.archive('user-1', 'g1');

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { status: 'archived' },
      });
    });

    it('reativa meta definindo status active', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'archived' }));
      getFeatureLimit.mockResolvedValue(null);
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ status: 'active' }));

      await service.unarchive('user-1', 'g1');

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { status: 'active' },
      });
    });

    it('archive retorna notFound quando Prisma lanca P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.goal.update as jest.Mock).mockRejectedValue(err);
      expect(await service.archive('user-1', 'g1')).toEqual({ notFound: true });
    });

    it('archive relanca outros erros', async () => {
      (prisma.goal.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.archive('user-1', 'g1')).rejects.toThrow('db down');
    });

    it('unarchive retorna notFound quando a meta nao e do usuario', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(null);

      expect(await service.unarchive('user-1', 'g1')).toEqual({ notFound: true });
      expect(prisma.goal.findUnique).toHaveBeenCalledWith({ where: { id: 'g1', userId: 'user-1' } });
      expect(prisma.goal.update).not.toHaveBeenCalled();
    });

    it('unarchive retorna notFound quando Prisma lanca P2025', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'archived' }));
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.goal.update as jest.Mock).mockRejectedValue(err);
      expect(await service.unarchive('user-1', 'g1')).toEqual({ notFound: true });
    });

    it('unarchive relanca outros erros', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'archived' }));
      (prisma.goal.update as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.unarchive('user-1', 'g1')).rejects.toThrow('db down');
    });

    it('unarchive confere o limite de metas ativas do plano (BIL-05)', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ status: 'archived' }));
      getFeatureLimit.mockResolvedValue(1);
      (prisma.goal.count as jest.Mock).mockResolvedValue(1);

      const result = await service.unarchive('user-1', 'g1');

      expect(result).toEqual({ limitReached: true, current: 1, limit: 1, featureKey: 'goals_active' });
      expect(getFeatureLimit).toHaveBeenCalledWith('user-1', 'goals_active');
      expect(prisma.goal.update).not.toHaveBeenCalled();
    });

    it('meta concluida e arquivada volta como concluida, sem consumir o limite (BIL-05)', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(
        baseGoal({ status: 'archived', completedAt: new Date('2026-08-01') }),
      );
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ status: 'completed' }));

      await service.unarchive('user-1', 'g1');

      expect(getFeatureLimit).not.toHaveBeenCalled();
      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { status: 'completed' },
      });
    });

    it.each(['active', 'completed'])('meta %s (nao arquivada) nao muda de status nem consome o limite', async (status) => {
      const goal = baseGoal({ status });
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(goal);

      const result = await service.unarchive('user-1', 'g1');

      expect(prisma.goal.update).not.toHaveBeenCalled();
      expect(getFeatureLimit).not.toHaveBeenCalled();
      expect(result).toMatchObject({ id: 'g1', status });
    });
  });

  describe('delete', () => {
    it('exclui meta com sucesso', async () => {
      (prisma.goal.delete as jest.Mock).mockResolvedValue({});

      const result = await service.delete('user-1', 'g1');

      expect(prisma.goal.delete).toHaveBeenCalledWith({ where: { id: 'g1', userId: 'user-1' } });
      expect(result).toEqual({ ok: true });
    });

    it('retorna notFound quando Prisma lanca P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.goal.delete as jest.Mock).mockRejectedValue(err);

      const result = await service.delete('user-1', 'g1');

      expect(result).toEqual({ notFound: true });
    });

    it('relanca outros erros', async () => {
      (prisma.goal.delete as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.delete('user-1', 'g1')).rejects.toThrow('db down');
    });
  });

  describe('addContribution', () => {
    it('retorna notFound quando meta nao existe', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.addContribution('user-1', 'g1', { amount: 100 });

      expect(result).toEqual({ notFound: true });
      expect(prisma.goalContribution.create).not.toHaveBeenCalled();
    });

    it('retorna conflict quando a meta e de progresso derivado', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ type: 'spending_limit' }));

      const result = await service.addContribution('user-1', 'g1', { amount: 100 });

      expect(result).toEqual({ conflict: true });
      expect(prisma.goalContribution.create).not.toHaveBeenCalled();
    });

    it('registra aporte sem concluir a meta quando abaixo do alvo', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '10000' }));
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue({
        id: 'c1', userId: 'user-1', goalId: 'g1', amount: '3000', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '3000' } },
      ]);

      const result = await service.addContribution('user-1', 'g1', { amount: 3000 });

      expect(prisma.goal.update).not.toHaveBeenCalled();
      if (!('contribution' in result)) throw new Error('resultado inesperado');
      expect(result.contribution.amount).toBe(3000);
      expect(result.goal.status).toBe('active');
      expect(result.goal.currentAmount).toBe(3000);
    });

    it('inclui contributedAt no payload quando informado', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '10000' }));
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue({
        id: 'c1', userId: 'user-1', goalId: 'g1', amount: '100', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([]);

      const contributedAt = new Date('2026-03-01');
      await service.addContribution('user-1', 'g1', { amount: 100, contributedAt });

      expect(prisma.goalContribution.create).toHaveBeenCalledWith({
        data: { userId: 'user-1', goalId: 'g1', amount: 100, note: null, contributedAt },
      });
    });

    it('conclui automaticamente a meta quando o aporte atinge o alvo', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '1000', status: 'active' }));
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue({
        id: 'c1', userId: 'user-1', goalId: 'g1', amount: '1000', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '1000' } },
      ]);
      (prisma.goal.update as jest.Mock).mockResolvedValue(
        baseGoal({ targetAmount: '1000', status: 'completed', completedAt: new Date() }),
      );

      const result = await service.addContribution('user-1', 'g1', { amount: 1000 });

      expect(prisma.goal.update).toHaveBeenCalledWith({
        where: { id: 'g1', userId: 'user-1' },
        data: { status: 'completed', completedAt: expect.any(Date) },
      });
      if (!('contribution' in result)) throw new Error('resultado inesperado');
      expect(result.goal.status).toBe('completed');
      expect(notifyUser).toHaveBeenCalledWith(
        'user-1',
        expect.objectContaining({
          templateKey: 'goal-reached',
          templateData: expect.objectContaining({ goalName: 'Reserva de emergencia', targetAmount: 1000 }),
          idempotencyKey: 'goal-reached:user-1:g1',
        }),
      );
    });

    it('nao envia e-mail quando o aporte nao atinge o alvo', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '10000' }));
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue({
        id: 'c1', userId: 'user-1', goalId: 'g1', amount: '3000', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '3000' } },
      ]);

      await service.addContribution('user-1', 'g1', { amount: 3000 });

      expect(notifyUser).not.toHaveBeenCalled();
    });

    it('nao reconclui meta ja concluida ao registrar novo aporte, nem envia e-mail de novo', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(
        baseGoal({ targetAmount: '1000', status: 'completed' }),
      );
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue({
        id: 'c2', userId: 'user-1', goalId: 'g1', amount: '200', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      });
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([
        { goalId: 'g1', _sum: { amount: '1200' } },
      ]);

      await service.addContribution('user-1', 'g1', { amount: 200 });

      expect(prisma.goal.update).not.toHaveBeenCalled();
      expect(notifyUser).not.toHaveBeenCalled();
    });
  });

  describe('addContribution com conta de origem (move dinheiro)', () => {
    const FROM = '11111111-1111-4111-8111-111111111111';
    const GOAL_ACCOUNT = '22222222-2222-4222-8222-222222222222';
    const created = (id = 'c1') => ({
      id, userId: 'user-1', goalId: 'g1', amount: '500', note: null, contributedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
    });

    beforeEach(() => {
      (prisma.goalContribution.create as jest.Mock).mockResolvedValue(created());
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([{ goalId: 'g1', _sum: { amount: '500' } }]);
      (prisma.account.findMany as jest.Mock).mockResolvedValue([]);
    });

    function legs() {
      return (prisma.transaction.create as jest.Mock).mock.calls.map(([args]) => args.data);
    }

    it('meta COM conta vinculada: vira transferencia (saida na origem, entrada na conta da meta), fora dos totais', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: GOAL_ACCOUNT }));

      const result = await service.addContribution('user-1', 'g1', {
        amount: 500, fromAccountId: FROM, contributedAt: new Date('2026-11-10'),
      });

      if (!('contribution' in result)) throw new Error('resultado inesperado');
      const [out, inn] = legs();
      expect(out).toMatchObject({
        userId: 'user-1', amount: 500, type: 'expense', accountId: FROM, excludedFromTotals: true,
        status: 'confirmed', description: 'Aporte na meta Reserva de emergencia',
      });
      expect(inn).toMatchObject({ type: 'income', accountId: GOAL_ACCOUNT, excludedFromTotals: true, amount: 500 });
      expect(out.transferGroupId).toBeTruthy();
      expect(out.transferGroupId).toBe(inn.transferGroupId);
      expect(out.goalContributionId).toBeTruthy();
      expect(out.goalContributionId).toBe(inn.goalContributionId);
      expect(result.transferGroupId).toBe(out.transferGroupId);
      // O aporte nasce com o mesmo id que as transacoes apontam e com a mesma data.
      expect(prisma.goalContribution.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ id: out.goalContributionId, contributedAt: new Date('2026-11-10') }),
      });
      expect(out.transactionDate).toEqual(new Date('2026-11-10'));
    });

    it('meta SEM conta vinculada: so a saida da conta de origem (dinheiro separado, nao gasto)', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: null }));

      await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM });

      const all = legs();
      expect(all).toHaveLength(1);
      expect(all[0]).toMatchObject({ type: 'expense', accountId: FROM, excludedFromTotals: true });
      // Tem transferGroupId: e ele que tira a perna do limite de transacoes do plano e da edicao.
      expect(all[0].transferGroupId).toBeTruthy();
    });

    it('sem data informada usa o dia de hoje no Brasil', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal());

      await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM });

      const [out] = legs();
      expect(out.transactionDate).toBeInstanceOf(Date);
      expect(out.transactionDate.getUTCHours()).toBe(0);
    });

    it('aporte e transacoes saem no mesmo lote: ou andam juntos ou nenhum anda', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: GOAL_ACCOUNT }));

      await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM });

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect((prisma.$transaction as jest.Mock).mock.calls[0][0]).toHaveLength(3);
    });

    it('sem conta de origem nada muda: so o aporte, nenhuma transacao', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: GOAL_ACCOUNT }));

      await service.addContribution('user-1', 'g1', { amount: 500 });

      expect(prisma.transaction.create).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('recusa a mesma conta como origem e destino (400) sem gravar nada', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: GOAL_ACCOUNT }));

      const result = await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: GOAL_ACCOUNT });

      expect(result).toEqual({ invalidAccount: true });
      expect(prisma.goalContribution.create).not.toHaveBeenCalled();
      expect(prisma.transaction.create).not.toHaveBeenCalled();
    });

    it('recusa conta conectada ao banco (origem ou conta da meta): o saldo vem do banco', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ accountId: GOAL_ACCOUNT }));
      (prisma.account.findMany as jest.Mock).mockResolvedValue([{ id: FROM, source: 'manual' }, { id: GOAL_ACCOUNT, source: 'open_finance' }]);

      const result = await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM });

      expect(result).toEqual({ connectedAccount: true });
      expect(prisma.goalContribution.create).not.toHaveBeenCalled();
    });

    it('conta de origem de outro usuario: a validacao de dono recusa antes de gravar', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal());
      (assertAccountsOwnedBy as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('Conta informada não encontrada.'), { statusCode: 400 }));

      await expect(service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM })).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.goalContribution.create).not.toHaveBeenCalled();
    });

    it('conclui a meta quando o aporte com conta atinge o alvo', async () => {
      (prisma.goal.findUnique as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '500' }));
      (prisma.goalContribution.groupBy as jest.Mock).mockResolvedValue([{ goalId: 'g1', _sum: { amount: '500' } }]);
      (prisma.goal.update as jest.Mock).mockResolvedValue(baseGoal({ targetAmount: '500', status: 'completed', completedAt: new Date() }));

      const result = await service.addContribution('user-1', 'g1', { amount: 500, fromAccountId: FROM });

      if (!('contribution' in result)) throw new Error('resultado inesperado');
      expect(result.goal.status).toBe('completed');
    });
  });

  describe('deleteContribution', () => {
    it('retorna notFound quando aporte nao existe', async () => {
      (prisma.goalContribution.findUnique as jest.Mock).mockResolvedValue(null);

      const result = await service.deleteContribution('user-1', 'g1', 'c1');

      expect(result).toEqual({ notFound: true });
      expect(prisma.goalContribution.delete).not.toHaveBeenCalled();
    });

    it('exclui aporte com sucesso', async () => {
      (prisma.goalContribution.findUnique as jest.Mock).mockResolvedValue({ id: 'c1' });
      (prisma.goalContribution.delete as jest.Mock).mockResolvedValue({});

      const result = await service.deleteContribution('user-1', 'g1', 'c1');

      expect(prisma.goalContribution.findUnique).toHaveBeenCalledWith({
        where: { id: 'c1', userId: 'user-1', goalId: 'g1' },
      });
      expect(prisma.goalContribution.delete).toHaveBeenCalledWith({ where: { id: 'c1', userId: 'user-1' } });
      expect(result).toEqual({ ok: true });
    });

    it('apaga junto as transacoes que o aporte gerou, antes do proprio aporte', async () => {
      (prisma.goalContribution.findUnique as jest.Mock).mockResolvedValue({ id: 'c1' });
      (prisma.goalContribution.delete as jest.Mock).mockResolvedValue({});

      await service.deleteContribution('user-1', 'g1', 'c1');

      expect(prisma.transaction.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', goalContributionId: 'c1' } });
      const order = [
        (prisma.transaction.deleteMany as jest.Mock).mock.invocationCallOrder[0],
        (prisma.goalContribution.delete as jest.Mock).mock.invocationCallOrder[0],
      ];
      expect(order[0]).toBeLessThan(order[1]);
    });
  });
});
