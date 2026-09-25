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
import { InvalidAiResponseError } from './financial-insight.errors';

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

describe('FinancialInsightsService — resposta da IA fora do contrato (bug 11)', () => {
  beforeEach(() => {
    jest.resetAllMocks();
    (prisma.financialInsight.findMany as jest.Mock).mockResolvedValue([]);
  });

  function mockAiResponse(body: unknown) {
    (aiAdapter.generate as jest.Mock).mockResolvedValue({
      text: typeof body === 'string' ? body : JSON.stringify(body),
      provider: 'gemini',
      durationMs: 100,
    });
  }

  function persistedItems() {
    return (prisma.financialInsight.createMany as jest.Mock).mock.calls[0][0].data;
  }

  it('o prompt lista os tipos permitidos', async () => {
    mockAiResponse([{ title: 'Dica', description: 'Revise seus gastos', type: 'tip' }]);

    await service.generate('user-1', {});

    const prompt = (aiAdapter.generate as jest.Mock).mock.calls[0][0] as string;
    expect(prompt).toContain('"saving"');
    expect(prompt).toContain('"alert"');
    expect(prompt).toContain('"tip"');
  });

  it('normaliza type desconhecido para tip em vez de rejeitar a resposta', async () => {
    mockAiResponse([{ title: 'Atencao', description: 'Gasto alto no mes', savingsAmount: 0, type: 'warning' }]);

    await service.generate('user-1', {});

    expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Atencao', type: 'tip' })]);
  });

  it('aceita type com caixa e espaços diferentes', async () => {
    mockAiResponse([{ title: 'Risco', description: 'Fatura acima da media', type: ' Alert ' }]);

    await service.generate('user-1', {});

    expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Risco', type: 'alert' })]);
  });

  it('descarta itens inválidos e mantém os válidos', async () => {
    mockAiResponse([
      { description: 'Sem titulo', type: 'tip' },
      { title: 'Valido', description: 'Guarde 10% do salario', savingsAmount: 10, type: 'saving' },
      { title: 'Negativo', description: 'Economia negativa', savingsAmount: -5, type: 'saving' },
    ]);

    await service.generate('user-1', {});

    expect(persistedItems()).toEqual([expect.objectContaining({ title: 'Valido', type: 'saving', savingsAmount: 10 })]);
  });

  it('limita o resultado a 4 itens', async () => {
    mockAiResponse(Array.from({ length: 6 }, (_, i) => ({ title: `Dica ${i}`, description: 'Descricao', type: 'tip' })));

    await service.generate('user-1', {});

    expect(persistedItems()).toHaveLength(4);
    expect(persistedItems()[3]).toMatchObject({ title: 'Dica 3' });
  });

  it('lança InvalidAiResponseError quando nenhum item é válido e preserva os insights anteriores', async () => {
    mockAiResponse([{ title: '', description: '' }, { foo: 'bar' }]);

    const error = await service.generate('user-1', {}).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(InvalidAiResponseError);
    expect(error).toMatchObject({
      statusCode: 502,
      message: 'A IA devolveu uma resposta inválida. Tente novamente.',
    });
    expect(prisma.financialInsight.deleteMany).not.toHaveBeenCalled();
    expect(prisma.financialInsight.createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['sem colchetes', 'não é JSON'],
    ['colchete sem fechamento', '[{"title":"x"'],
    ['JSON malformado', '[oops]'],
    ['conteúdo que não é array', ']1['],
    ['array vazio', '[]'],
  ])('lança InvalidAiResponseError: %s', async (_caso, text) => {
    mockAiResponse(text);

    await expect(service.generate('user-1', {})).rejects.toBeInstanceOf(InvalidAiResponseError);
    expect(prisma.financialInsight.deleteMany).not.toHaveBeenCalled();
  });
});
