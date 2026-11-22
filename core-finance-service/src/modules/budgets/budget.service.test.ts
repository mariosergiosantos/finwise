jest.mock('../../lib/prisma', () => ({
  prisma: {
    budget: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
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

import { prisma } from '../../lib/prisma';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { BudgetService } from './budget.service';

const service = new BudgetService();

const getFeatureLimit = billingFeatureGateClient.getFeatureLimit as jest.Mock;
const findMany = prisma.budget.findMany as jest.Mock;
const upsert = prisma.budget.upsert as jest.Mock;

const NOW = new Date(2026, 10, 14); // 14/11/2026 (mês 11)

function version(overrides: Record<string, unknown> = {}) {
  return {
    id: 'b1',
    userId: 'user-1',
    categoryId: 'c1',
    monthlyLimit: '500',
    month: 9,
    year: 2026,
    active: true,
    sharedWithFamily: false,
    category: { id: 'c1', name: 'Alimentação' },
    ...overrides,
  };
}

describe('BudgetService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(NOW);
    (prisma.category.count as jest.Mock).mockResolvedValue(1);
  });

  afterEach(() => jest.useRealTimers());

  describe('list', () => {
    it('devolve um orçamento por categoria no mês atual, com o limite como number', async () => {
      findMany.mockResolvedValue([
        version({ id: 'b-nov', month: 11, monthlyLimit: '1000.50' }),
        version({ id: 'b-set', month: 9, monthlyLimit: '500' }),
      ]);

      const result = await service.list('user-1');

      expect(result).toHaveLength(1);
      expect(result[0]).toMatchObject({ id: 'b-nov', monthlyLimit: 1000.5 });
      expect(typeof result[0].monthlyLimit).toBe('number');
      expect(findMany.mock.calls[0][0].where).toMatchObject({
        OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 11 } }],
      });
    });

    it('um orçamento criado em setembro continua valendo em novembro', async () => {
      findMany.mockResolvedValue([version({ month: 9 })]);

      const result = await service.list('user-1');

      expect(result).toHaveLength(1);
      expect(result[0].month).toBe(9);
    });

    it('aceita outro mês de referência (o histórico mostra o limite que valia na época)', async () => {
      findMany.mockResolvedValue([version({ month: 9, monthlyLimit: '500' })]);

      await service.list('user-1', 10, 2026);

      expect(findMany.mock.calls[0][0].where).toMatchObject({
        OR: [{ year: { lt: 2026 } }, { year: 2026, month: { lte: 10 } }],
      });
    });

    it('não lista a categoria excluída', async () => {
      findMany.mockResolvedValue([version({ month: 11, active: false }), version({ month: 9 })]);

      expect(await service.list('user-1')).toEqual([]);
    });
  });

  describe('upsert', () => {
    it('rejeita com 400 quando a categoria pertence a outro usuario', async () => {
      (prisma.category.count as jest.Mock).mockResolvedValue(0);

      await expect(
        service.upsert('user-1', { categoryId: 'categoria-de-outro', monthlyLimit: 300 }),
      ).rejects.toMatchObject({ statusCode: 400 });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('usa mês/ano atuais quando não informados', async () => {
      findMany.mockResolvedValue([version()]);
      upsert.mockResolvedValue(version({ monthlyLimit: '500' }));

      await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 500 });

      expect(upsert.mock.calls[0][0].where.userId_categoryId_month_year).toEqual({
        userId: 'user-1',
        categoryId: 'c1',
        month: 11,
        year: 2026,
      });
    });

    it('usa o mês do Brasil, não o do relógio UTC do servidor, na virada do mês (PLAN-02)', async () => {
      // 30/11 22:00 em Brasilia = 01/12 01:00 UTC
      jest.setSystemTime(new Date('2026-12-01T01:00:00Z'));
      findMany.mockResolvedValue([version()]);
      upsert.mockResolvedValue(version({ monthlyLimit: '500' }));

      await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 500 });

      expect(upsert.mock.calls[0][0].where.userId_categoryId_month_year).toMatchObject({ month: 11, year: 2026 });
    });

    it('editar a categoria que já tem orçamento não consome o limite do plano, mesmo num mês novo', async () => {
      // Existe versão de setembro; em novembro a edição cria uma versão nova, mas não é uma categoria nova.
      findMany.mockResolvedValue([version({ month: 9 })]);
      upsert.mockResolvedValue(version({ month: 11, monthlyLimit: '650' }));

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 650 });

      expect(getFeatureLimit).not.toHaveBeenCalled();
      expect(result).toMatchObject({ monthlyLimit: 650 });
    });

    it('a versão nova herda o compartilhamento da anterior quando não é informado', async () => {
      findMany.mockResolvedValue([version({ month: 9, sharedWithFamily: true })]);
      upsert.mockResolvedValue(version());

      await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 650 });

      expect(upsert.mock.calls[0][0].create).toMatchObject({ sharedWithFamily: true });
      expect(upsert.mock.calls[0][0].update).toEqual({ monthlyLimit: 650, active: true });
    });

    it('recriar um orçamento excluído reativa a versão', async () => {
      findMany.mockResolvedValue([version({ month: 11, active: false })]);
      getFeatureLimit.mockResolvedValue(null);
      upsert.mockResolvedValue(version());

      await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 400 });

      expect(upsert.mock.calls[0][0].update).toMatchObject({ monthlyLimit: 400, active: true });
    });

    it('categoria nova sem limite de plano (undefined/null) é criada sem checar contagem', async () => {
      findMany.mockResolvedValue([]);
      getFeatureLimit.mockResolvedValue(null);
      upsert.mockResolvedValue(version({ id: 'b2', monthlyLimit: '300' }));

      const result = await service.upsert('user-1', { categoryId: 'c1', monthlyLimit: 300, month: 3, year: 2026 });

      expect(result).toMatchObject({ monthlyLimit: 300 });
      expect(upsert.mock.calls[0][0].create).toMatchObject({ sharedWithFamily: false });
    });

    it('retorna limitReached quando as categorias com orçamento vigente atingem o limite do plano', async () => {
      findMany.mockResolvedValue([
        version({ categoryId: 'c-a', category: { id: 'c-a', name: 'A' } }),
        version({ categoryId: 'c-b', category: { id: 'c-b', name: 'B' } }),
      ]);
      getFeatureLimit.mockResolvedValue(2);

      const result = await service.upsert('user-1', { categoryId: 'c-nova', monthlyLimit: 300 });

      expect(result).toEqual({ limitReached: true, current: 2, limit: 2, featureKey: expect.any(String) });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('o histórico de meses antigos não conta contra o limite: só as categorias vigentes', async () => {
      // 3 linhas, mas só 2 categorias (a de setembro foi substituída pela de novembro).
      findMany.mockResolvedValue([
        version({ id: 'x1', month: 11, categoryId: 'c-a', category: { id: 'c-a', name: 'A' } }),
        version({ id: 'x2', month: 9, categoryId: 'c-a', category: { id: 'c-a', name: 'A' } }),
        version({ id: 'x3', month: 9, categoryId: 'c-b', category: { id: 'c-b', name: 'B' } }),
      ]);
      getFeatureLimit.mockResolvedValue(3);
      upsert.mockResolvedValue(version({ id: 'b9' }));

      const result = await service.upsert('user-1', { categoryId: 'c-c', monthlyLimit: 100 });

      expect(result).toMatchObject({ id: 'b9' });
    });

    describe('mês anterior ao atual (BIL-05)', () => {
      // Outubro e novembro já têm 2 categorias vigentes; setembro não tinha nenhuma.
      const full = [
        version({ id: 'n1', month: 11, categoryId: 'c-a', category: { id: 'c-a', name: 'A' } }),
        version({ id: 'o1', month: 10, categoryId: 'c-b', category: { id: 'c-b', name: 'B' } }),
      ];

      it('criar em setembro conta as categorias vigentes até o mês atual', async () => {
        findMany.mockResolvedValue(full);
        getFeatureLimit.mockResolvedValue(2);

        const result = await service.upsert('user-1', { categoryId: 'c-nova', monthlyLimit: 300, month: 9, year: 2026 });

        expect(result).toEqual({ limitReached: true, current: 2, limit: 2, featureKey: 'budgets_active' });
        expect(upsert).not.toHaveBeenCalled();
      });

      it('com folga em todos os meses até o atual, grava', async () => {
        findMany.mockResolvedValue(full);
        getFeatureLimit.mockResolvedValue(3);
        upsert.mockResolvedValue(version({ id: 'b3', month: 9 }));

        const result = await service.upsert('user-1', { categoryId: 'c-nova', monthlyLimit: 300, month: 9, year: 2026 });

        expect(result).toMatchObject({ id: 'b3' });
      });

      it('para de contar no mês em que a categoria já tem versão mais nova (ex. excluída em outubro)', async () => {
        findMany.mockResolvedValue([
          ...full,
          version({ id: 'x-del', month: 10, categoryId: 'c-nova', active: false, category: { id: 'c-nova', name: 'N' } }),
        ]);
        getFeatureLimit.mockResolvedValue(2);
        upsert.mockResolvedValue(version({ id: 'b4', month: 9 }));

        const result = await service.upsert('user-1', { categoryId: 'c-nova', monthlyLimit: 300, month: 9, year: 2026 });

        expect(result).toMatchObject({ id: 'b4' });
      });
    });

    describe('versões em mês futuro (BIL-05)', () => {
      // Relógio fixo em 14/11/2026 (beforeEach). A, B e C valem a partir de dezembro.
      const december = ['c-a', 'c-b', 'c-c'].map((categoryId) =>
        version({ id: `d-${categoryId}`, month: 12, categoryId, category: { id: categoryId, name: categoryId } }),
      );

      it('criar em novembro confere também dezembro, onde já há 3 vigentes', async () => {
        findMany.mockResolvedValue(december);
        getFeatureLimit.mockResolvedValue(3);

        const result = await service.upsert('user-1', { categoryId: 'c-d', monthlyLimit: 100, month: 11, year: 2026 });

        expect(result).toEqual({ limitReached: true, current: 3, limit: 3, featureKey: 'budgets_active' });
        expect(upsert).not.toHaveBeenCalled();
        // Sem teto de mês na consulta: precisa enxergar as versões futuras.
        expect(findMany.mock.calls[0][0].where).toEqual({ userId: 'user-1' });
      });

      it('criar em mês passado também alcança as versões futuras', async () => {
        findMany.mockResolvedValue(december);
        getFeatureLimit.mockResolvedValue(3);

        const result = await service.upsert('user-1', { categoryId: 'c-d', monthlyLimit: 100, month: 8, year: 2026 });

        expect(result).toMatchObject({ limitReached: true, current: 3 });
      });

      it('com folga no futuro, grava', async () => {
        findMany.mockResolvedValue(december);
        getFeatureLimit.mockResolvedValue(4);
        upsert.mockResolvedValue(version({ id: 'b5', month: 11 }));

        const result = await service.upsert('user-1', { categoryId: 'c-d', monthlyLimit: 100, month: 11, year: 2026 });

        expect(result).toMatchObject({ id: 'b5' });
      });
    });
  });

  describe('delete', () => {
    it('retorna notFound quando o orçamento não é do usuário', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(null);

      expect(await service.delete('user-1', 'b1')).toEqual({ notFound: true });
      expect(prisma.budget.findFirst).toHaveBeenCalledWith({ where: { id: 'b1', userId: 'user-1' } });
    });

    it('na virada do mês em UTC ainda é o mês do Brasil: a linha de novembro é a do mês atual (PLAN-02)', async () => {
      jest.setSystemTime(new Date('2026-12-01T01:00:00Z'));
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 11 }));
      (prisma.budget.count as jest.Mock).mockResolvedValue(0);

      expect(await service.delete('user-1', 'b1')).toEqual({ ok: true });
      expect(prisma.budget.delete).toHaveBeenCalledWith({ where: { id: 'b1' } });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('do mês atual e sem versão anterior: apaga a linha', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 11 }));
      (prisma.budget.count as jest.Mock).mockResolvedValue(0);

      expect(await service.delete('user-1', 'b1')).toEqual({ ok: true });
      expect(prisma.budget.delete).toHaveBeenCalledWith({ where: { id: 'b1' } });
      expect(upsert).not.toHaveBeenCalled();
    });

    it('do mês atual com versão anterior: vira versão inativa e preserva o histórico', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 11 }));
      (prisma.budget.count as jest.Mock).mockResolvedValue(1);

      expect(await service.delete('user-1', 'b1')).toEqual({ ok: true });
      expect(prisma.budget.delete).not.toHaveBeenCalled();
      expect(upsert.mock.calls[0][0]).toMatchObject({
        where: { userId_categoryId_month_year: { userId: 'user-1', categoryId: 'c1', month: 11, year: 2026 } },
        update: { active: false },
      });
    });

    it('versão antiga já substituída por outra mais nova: não é a vigente, responde notFound', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 9 }));
      (prisma.budget.count as jest.Mock).mockResolvedValue(1);

      expect(await service.delete('user-1', 'b1')).toEqual({ notFound: true });
      expect(upsert).not.toHaveBeenCalled();
      expect((prisma.budget.count as jest.Mock).mock.calls[0][0].where.AND).toEqual([
        { OR: [{ year: { gt: 2026 } }, { year: 2026, month: { gt: 9 } }] },
      ]);
    });

    it('versão de mês anterior (a vigente): cria a versão inativa no mês atual, sem tocar nas antigas', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 9, sharedWithFamily: true }));
      (prisma.budget.count as jest.Mock).mockResolvedValue(0);

      expect(await service.delete('user-1', 'b1')).toEqual({ ok: true });
      expect(prisma.budget.delete).not.toHaveBeenCalled();
      expect(upsert.mock.calls[0][0].create).toMatchObject({
        userId: 'user-1',
        categoryId: 'c1',
        month: 11,
        year: 2026,
        active: false,
        sharedWithFamily: true,
      });
    });

    it('versão futura: apaga a linha', async () => {
      (prisma.budget.findFirst as jest.Mock).mockResolvedValue(version({ month: 1, year: 2027 }));

      expect(await service.delete('user-1', 'b1')).toEqual({ ok: true });
      expect(prisma.budget.delete).toHaveBeenCalledWith({ where: { id: 'b1' } });
    });
  });
});
