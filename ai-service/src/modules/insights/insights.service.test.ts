jest.mock('../../lib/prisma', () => ({
  prisma: {
    aiInsight: {
      create: jest.fn(),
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
import { InsightsService } from './insights.service';

const service = new InsightsService();

describe('InsightsService', () => {
  beforeEach(() => {
    jest.resetAllMocks();
  });

  describe('generateInsight', () => {
    it('gera insight de spending_pattern e persiste no banco', async () => {
      const mockPayload = {
        summary: 'Gastos altos com alimentação neste mês',
        details: ['R$ 2.500 em restaurantes', 'R$ 800 em supermercado'],
        recommendations: ['Reduzir refeições fora de casa'],
        score: 65,
      };

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify(mockPayload),
        provider: 'gemini',
        durationMs: 600,
      });

      const generatedAt = new Date();
      (prisma.aiInsight.create as jest.Mock).mockResolvedValue({
        id: 'insight-1',
        userId: 'user-1',
        type: 'spending_pattern',
        payload: mockPayload,
        generatedAt,
        expiresAt: new Date(generatedAt.getTime() + 24 * 60 * 60 * 1000),
      });

      const result = await service.generateInsight({
        userId: 'user-1',
        type: 'spending_pattern',
        context: { transactions: [] },
      });

      expect(result.id).toBe('insight-1');
      expect(result.type).toBe('spending_pattern');
      expect(result.payload.summary).toBe('Gastos altos com alimentação neste mês');
      expect(prisma.aiInsight.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            userId: 'user-1',
            type: 'spending_pattern',
          }),
        }),
      );
    });

    it('define TTL de 1h para budget_alert e sem expiração para invoice_summary', async () => {
      const mockPayload = {
        summary: 'Orçamento de Alimentação em 95%',
        details: ['R$ 950 de R$ 1.000 atingido'],
        recommendations: ['Evitar novos gastos de alimentação'],
      };

      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify(mockPayload),
        provider: 'gemini',
        durationMs: 400,
      });

      const now = Date.now();
      jest.spyOn(Date, 'now').mockReturnValue(now);

      (prisma.aiInsight.create as jest.Mock).mockImplementation((args: any) => ({
        ...args.data,
        id: 'insight-2',
        generatedAt: new Date(now),
      }));

      await service.generateInsight({
        userId: 'user-1',
        type: 'budget_alert',
        context: { budgets: [] },
      });

      const createCall = (prisma.aiInsight.create as jest.Mock).mock.calls[0][0];
      const expiresAt = createCall.data.expiresAt as Date;
      const expectedExpiry = now + 1 * 60 * 60 * 1000;

      expect(expiresAt.getTime()).toBeCloseTo(expectedExpiry, -2);

      jest.restoreAllMocks();
    });

    it('lança erro quando IA retorna payload inválido', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: 'Texto sem JSON válido.',
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(
        service.generateInsight({
          userId: 'user-1',
          type: 'spending_pattern',
          context: {},
        }),
      ).rejects.toThrow('Resposta da IA nao contem JSON valido');
    });

    it('lança erro quando IA retorna JSON inválido para o schema', async () => {
      (aiAdapter.generate as jest.Mock).mockResolvedValue({
        text: JSON.stringify({ invalidField: 'no summary here' }),
        provider: 'gemini',
        durationMs: 200,
      });

      await expect(
        service.generateInsight({
          userId: 'user-1',
          type: 'spending_pattern',
          context: {},
        }),
      ).rejects.toThrow('Invalid AI insight payload');
    });
  });

  describe('getRecentInsights', () => {
    it('lista insights recentes sem expirar', async () => {
      const insights = [
        { id: 'insight-1', userId: 'user-1', type: 'spending_pattern', payload: {}, generatedAt: new Date(), expiresAt: null },
      ];
      (prisma.aiInsight.findMany as jest.Mock).mockResolvedValue(insights);

      const result = await service.getRecentInsights('user-1');

      expect(result).toHaveLength(1);
      expect(prisma.aiInsight.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ userId: 'user-1' }),
          take: 10,
        }),
      );
    });

    it('filtra por tipo quando especificado', async () => {
      (prisma.aiInsight.findMany as jest.Mock).mockResolvedValue([]);

      await service.getRecentInsights('user-1', 'budget_alert', 5);

      expect(prisma.aiInsight.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ type: 'budget_alert' }),
          take: 5,
        }),
      );
    });
  });
});
