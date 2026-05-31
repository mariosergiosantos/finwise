jest.mock('../../lib/prisma', () => ({
  prisma: {
    financialInsight: {
      deleteMany: jest.fn(),
      createMany: jest.fn(),
      findMany: jest.fn(),
    },
  },
}));

jest.mock('../../lib/ai-adapter', () => ({
  aiAdapter: {
    generate: jest.fn(),
  },
}));

import { aiAdapter } from '../../lib/ai-adapter';
import { prisma } from '../../lib/prisma';
import { FinancialInsightsService } from './financial-insight.service';

const service = new FinancialInsightsService();

describe('FinancialInsightsService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('generate', () => {
    it('chama aiAdapter, persiste insights e retorna array formatado', async () => {
      const mockInsights = [
        { title: 'Reduza gastos em delivery', description: 'Você gastou R$800 em delivery este mês.', savingsAmount: 400, type: 'saving' },
        { title: 'Assinatura duplicada', description: 'Netflix aparece duas vezes na sua fatura.', savingsAmount: 55, type: 'alert' },
      ];

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify(mockInsights),
        provider: 'gemini',
        durationMs: 800,
      });

      const createdAt = new Date('2026-05-24T10:00:00Z');
      (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue(
        mockInsights.map((insight, index) => ({
          id: `id-${index}`,
          userId: 'user-1',
          title: insight.title,
          description: insight.description,
          savingsAmount: insight.savingsAmount,
          type: insight.type,
          createdAt,
        })),
      );

      const result = await service.generate('user-1', { summary: {}, subscriptions: [], budgets_variance: [] });

      expect(aiAdapter.generate).toHaveBeenCalledTimes(1);
      expect(prisma.financialInsight.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
      expect(prisma.financialInsight.createMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.arrayContaining([
            expect.objectContaining({ userId: 'user-1', title: 'Reduza gastos em delivery' }),
          ]),
        }),
      );
      expect(result).toHaveLength(2);
      expect(result[0]).toMatchObject({
        title: 'Reduza gastos em delivery',
        savingsAmount: mockInsights[0].savingsAmount,
      });
    });

    it('lança erro quando IA retorna JSON inválido', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: 'não é JSON',
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(service.generate('user-1', {})).rejects.toThrow();
    });

    it('lança erro quando IA retorna array vazio', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: '[]',
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(service.generate('user-1', {})).rejects.toThrow();
    });
  });

  describe('getRecent', () => {
    it('retorna insights recentes do usuário ordenados por data', async () => {
      const rows = [
        {
          id: 'id-1',
          userId: 'user-1',
          title: 'Tip A',
          description: 'Desc A',
          savingsAmount: 0,
          type: 'tip',
          createdAt: new Date(),
        },
      ];
      (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue(rows);

      const result = await service.getRecent('user-1');

      expect(prisma.financialInsight.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'user-1' } }),
      );
      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Tip A');
    });
  });
});

describe('FinancialInsightsService optional AI fields', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it('remove markdown fences and applies defaults for optional fields', async () => {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({
      text: '```json\n[{"title":"Dica","description":"Revise seus gastos"}]\n```',
      provider: 'gemini',
      durationMs: 300,
    });
    (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue([]);

    await service.generate('user-1', { summary: {} });

    expect(prisma.financialInsight.createMany).toHaveBeenCalledWith({
      data: [{
        userId: 'user-1',
        title: 'Dica',
        description: 'Revise seus gastos',
        savingsAmount: 0,
        type: 'tip',
      }],
    });
  });
});
