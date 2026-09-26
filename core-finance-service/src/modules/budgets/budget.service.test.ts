jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      count: jest.fn(),
      upsert: jest.fn(),
      delete: jest.fn(),
    },
    category: {
      count: jest.fn(),
    },
  },
}));

jest.mock('../../lib/billing-service.client', () => ({
  billingFeatureGateClient: {
    getFeatureLimit: jest.fn(),
  },
}));

import { Prisma } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { BudgetService } from './budget.service';

const service = new BudgetService();

const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;

describe('BudgetService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('list', () => {
    it('escopa por userId, ordena por nome da categoria e converte monthlyLimit para number', async () => {
      (prisma.budget.findMany as jest.Mock).mockResolvedValue([
        { id: 'b1', userId: 'user-1', categoryId: 'c1', monthlyLimit: '1000.50', month: 5, year: 2026, category: { id: 'c1', name: 'Alimentação' } },
      ]);

      const result = await service.list('user-1');

      expect(prisma.budget.findMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        orderBy: { category: { name: 'asc' } },
        include: { category: true },
      });
      expect(result[0].monthlyLimit).toBe(1000.5);
      expect(typeof result[0].monthlyLimit).toBe('number');
    });
  });

  describe('upsert', () => {
    beforeEach(() => {
      (prisma.category.count as jest.Mock).mockResolvedValue(1);
    });

    it('rejeita com 400 quando a categoria pertence a outro usuario', async () => {
      (prisma.category.count as jest.Mock).mockResolvedValue(0);

      await expect(
        service.upsert('user-1', { categoryId: 'categoria-de-outro', monthlyLimit: 300 }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(prisma.budget.upsert).not.toHaveBeenCalled();
    });

    it('usa mês/ano atuais quando não informados', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue({ id: 'b1' });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b1', monthlyLimit: '500', category: null });

      const now = new Date();
      await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 500 });

      const whereKey = (prisma.budget.findUnique as jest.Mock).mock.calls[0][0].where.userId_categoryId_month_year;
      expect(whereKey.month).toBe(now.getMonth() + 1);
      expect(whereKey.year).toBe(now.getFullYear());
    });

    it('não checa limite quando budget já existe e faz upsert', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue({ id: 'b1' });
      (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b1', monthlyLimit: '500', category: { id: 'c1', name: 'X' } });

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 500, month: 3, year: 2026 });

      expect(getFeatureLimit).not.toHaveBeenCalled();
      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).toMatchObject({ monthlyLimit: 500 });
    });

    it('cria novo budget quando limite não definido (undefined/null)', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      getFeatureLimit.mockResolvedValue(null);
      (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b2', monthlyLimit: '300', category: null });

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 300, month: 3, year: 2026 });

      expect(prisma.budget.count).not.toHaveBeenCalled();
      expect(result).toMatchObject({ monthlyLimit: 300 });
    });

    it('retorna limitReached quando contagem atinge o limite do plano', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      getFeatureLimit.mockResolvedValue(2);
      (prisma.budget.count as jest.Mock).mockResolvedValue(2);

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 300, month: 3, year: 2026 });

      expect(result).toEqual({
        limitReached: true,
        current: 2,
        limit: 2,
        featureKey: expect.any(String),
      });
      expect(prisma.budget.upsert).not.toHaveBeenCalled();
    });

    it('cria budget quando contagem abaixo do limite', async () => {
      (prisma.budget.findUnique as jest.Mock).mockResolvedValue(null);
      getFeatureLimit.mockResolvedValue(5);
      (prisma.budget.count as jest.Mock).mockResolvedValue(1);
      (prisma.budget.upsert as jest.Mock).mockResolvedValue({ id: 'b3', monthlyLimit: '300', category: null });

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 300, month: 3, year: 2026 });

      expect(prisma.budget.upsert).toHaveBeenCalled();
      expect(result).toMatchObject({ monthlyLimit: 300 });
    });
  });

  describe('delete', () => {
    it('retorna ok ao deletar com sucesso', async () => {
      (prisma.budget.delete as jest.Mock).mockResolvedValue({});
      const result = await service.delete('user-1', 'b1');
      expect(prisma.budget.delete).toHaveBeenCalledWith({ where: { id: 'b1', userId: 'user-1' } });
      expect(result).toEqual({ ok: true });
    });

    it('retorna notFound quando Prisma lança P2025', async () => {
      const err = new Prisma.PrismaClientKnownRequestError('not found', { code: 'P2025', clientVersion: '7.0.0' });
      (prisma.budget.delete as jest.Mock).mockRejectedValue(err);
      const result = await service.delete('user-1', 'b1');
      expect(result).toEqual({ notFound: true });
    });

    it('relança outros erros', async () => {
      (prisma.budget.delete as jest.Mock).mockRejectedValue(new Error('db down'));
      await expect(service.delete('user-1', 'b1')).rejects.toThrow('db down');
    });
  });
});
