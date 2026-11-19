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
import type { InsightsContext } from '../../lib/core-finance-service.client';
import { prisma } from '../../lib/prisma';
import { FinancialInsightsService } from './financial-insight.service';
import { InvalidAiResponseError } from './financial-insight.errors';

const service = new FinancialInsightsService();
const findMany = prisma.financialInsight.findMany as jest.Mock;
const deleteMany = prisma.financialInsight.deleteMany as jest.Mock;
const createMany = prisma.financialInsight.createMany as jest.Mock;
const generateAi = aiAdapter.generate as jest.Mock;

const EXPECTED_ORDER = [{ priority: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }];

const CONTEXT: InsightsContext = {
  period: {
    today: '2026-11-18',
    dayOfMonth: 18,
    daysInMonth: 30,
    focus: 'current_month',
    label: 'novembro de 2026 (dia 18 de 30)',
    from: '2026-11-01',
    to: '2026-11-30',
  },
  summary: { income: 8000, expenses: 5200.5, net: 2799.5, savingsRatePercent: 35, transactionCount: 84 },
  signals: [
    {
      id: 'budget_over:Delivery',
      kind: 'budget_over',
      severity: 'high',
      facts: { category: 'Delivery', spentLabel: 'R$ 812,40', limitLabel: 'R$ 600,00' },
      estimatedMonthlySavings: 212.43,
      target: 'budgets',
    },
    {
      id: 'subscription_increased:Streaming',
      kind: 'subscription_increased',
      severity: 'medium',
      facts: { name: 'Streaming', oldLabel: 'R$ 39,90', newLabel: 'R$ 55,90' },
      estimatedMonthlySavings: 16,
      target: 'transactions',
    },
    {
      id: 'good_savings_rate',
      kind: 'good_savings_rate',
      severity: 'low',
      facts: { savingsRateLabel: '35%' },
      target: 'analysis',
    },
  ],
};

const FEW_DATA_CONTEXT: InsightsContext = {
  period: { label: 'novembro de 2026 (dia 3 de 30)', focus: 'current_month' },
  summary: { monthsOfHistory: 1, transactionCount: 4 },
  signals: [],
};

const ALL_GOOD_CONTEXT: InsightsContext = {
  period: { label: 'novembro de 2026 (dia 18 de 30)', focus: 'current_month' },
  summary: { monthsOfHistory: 8, transactionCount: 90 },
  signals: [],
};

function mockAiResponse(body: unknown) {
  generateAi.mockResolvedValue({
    text: typeof body === 'string' ? body : JSON.stringify(body),
    provider: 'gemini',
    durationMs: 100,
  });
}

function item(overrides: Record<string, unknown> = {}) {
  return {
    signalId: 'budget_over:Delivery',
    title: 'Delivery passou do orçamento',
    description: 'Você gastou R$ 812,40 em Delivery, acima do limite de R$ 600,00.',
    action: 'Revise os pedidos de Delivery desta semana.',
    type: 'alert',
    priority: 1,
    ...overrides,
  };
}

/** Dica geral (sem sinal) sem nenhum número, como o prompt pede. */
function general(overrides: Record<string, unknown> = {}) {
  return {
    signalId: null,
    title: 'Revise seus orçamentos',
    description: 'Olhar os orçamentos toda semana ajuda a evitar surpresas.',
    action: 'Abra a tela de orçamentos.',
    type: 'tip',
    priority: 3,
    ...overrides,
  };
}

function persistedItems() {
  return createMany.mock.calls[0][0].data as Array<Record<string, unknown>>;
}

function sentPrompt() {
  return generateAi.mock.calls[0][0] as string;
}

beforeEach(() => {
  jest.resetAllMocks();
  findMany.mockResolvedValue([]);
  jest.spyOn(console, 'info').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('FinancialInsightsService.generate — prompt', () => {
  it('lê os títulos atuais antes de apagar e os manda no prompt, com os sinais e o período', async () => {
    findMany.mockResolvedValueOnce([{ title: 'Delivery acima do orçamento' }, { title: 'Boa poupança' }]);
    mockAiResponse([item()]);

    await service.generate('user-1', CONTEXT);

    expect(findMany).toHaveBeenNthCalledWith(1, { where: { userId: 'user-1' }, select: { title: true } });
    expect(findMany.mock.invocationCallOrder[0]).toBeLessThan(deleteMany.mock.invocationCallOrder[0]);
    expect(generateAi).toHaveBeenCalledWith(expect.any(String), { format: 'json' });

    const prompt = sentPrompt();
    expect(prompt).toContain('novembro de 2026 (dia 18 de 30)');
    expect(prompt).toContain('"id":"budget_over:Delivery"');
    expect(prompt).toContain('"id":"subscription_increased:Streaming"');
    expect(prompt).toContain('"Delivery acima do orçamento"');
    expect(prompt).toContain('"Boa poupança"');
  });

  it('sem sinais e com poucos dados usa o prompt de primeiros passos e aceita até 3 dicas gerais', async () => {
    mockAiResponse([
      general({ title: 'Categorize suas transações' }),
      general({ title: 'Crie um orçamento' }),
      general({ title: 'Crie uma meta' }),
      general({ title: 'Quarta dica' }),
    ]);

    await service.generate('user-1', FEW_DATA_CONTEXT);

    expect(sentPrompt()).toContain('primeiros passos');
    expect(persistedItems().map((row) => row.title)).toEqual([
      'Categorize suas transações',
      'Crie um orçamento',
      'Crie uma meta',
    ]);
    expect(persistedItems()[0]).toMatchObject({ savingsAmount: 0, signalKind: null, target: null });
  });

  it('sem sinais e com histórico usa o modo "tudo em ordem" e aceita até 3 dicas gerais', async () => {
    mockAiResponse([general({ title: 'A' }), general({ title: 'B' }), general({ title: 'C' }), general({ title: 'D' })]);

    await service.generate('user-1', ALL_GOOD_CONTEXT);

    expect(sentPrompt()).toContain('está tudo em ordem');
    expect(sentPrompt()).not.toContain('primeiros passos');
    expect(persistedItems().map((row) => row.title)).toEqual(['A', 'B', 'C']);
  });
});

describe('FinancialInsightsService.generate — validação contra os sinais', () => {
  it('descarta item com signalId que não existe no contexto (alucinação)', async () => {
    mockAiResponse([item({ signalId: 'budget_over:Inventado', title: 'Falso' }), item()]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems().map((row) => row.title)).toEqual(['Delivery passou do orçamento']);
  });

  it('mantém só o primeiro item com signalId null', async () => {
    mockAiResponse([
      general({ title: 'Dica geral um' }),
      item(),
      general({ title: 'Dica geral dois' }),
      { title: 'Sem signalId', description: 'Também vira null.', type: 'tip' },
    ]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems().map((row) => row.title)).toEqual(['Dica geral um', 'Delivery passou do orçamento']);
  });

  it('mantém só um item por sinal', async () => {
    mockAiResponse([item(), item({ title: 'Repetido' })]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems().map((row) => row.title)).toEqual(['Delivery passou do orçamento']);
  });

  it('savingsAmount é anual e vem do sinal, ignorando o número do modelo', async () => {
    mockAiResponse([
      item({ savingsAmount: 99999 }),
      item({ signalId: 'subscription_increased:Streaming', title: 'Assinatura subiu', type: 'saving' }),
      item({ signalId: 'good_savings_rate', title: 'Boa poupança', type: 'achievement', savingsAmount: 500 }),
    ]);

    await service.generate('user-1', CONTEXT);

    const [budget, subscription, positive] = persistedItems();
    expect(budget.savingsAmount).toBe(2549.16);
    expect(subscription.savingsAmount).toBe(192);
    expect(positive.savingsAmount).toBe(0);
  });

  it('copia signalKind e target do sinal e grava action e priority', async () => {
    mockAiResponse([
      item(),
      general({ title: 'Dica geral', action: undefined }),
    ]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()).toEqual([
      {
        userId: 'user-1',
        title: 'Delivery passou do orçamento',
        description: 'Você gastou R$ 812,40 em Delivery, acima do limite de R$ 600,00.',
        action: 'Revise os pedidos de Delivery desta semana.',
        savingsAmount: 2549.16,
        type: 'alert',
        priority: 1,
        signalKind: 'budget_over',
        target: 'budgets',
      },
      {
        userId: 'user-1',
        title: 'Dica geral',
        description: 'Olhar os orçamentos toda semana ajuda a evitar surpresas.',
        action: null,
        savingsAmount: 0,
        type: 'tip',
        priority: 3,
        signalKind: null,
        target: null,
      },
    ]);
  });

  it('grava título, descrição e ação começando com letra maiúscula', async () => {
    mockAiResponse([item({ title: 'delivery passou', description: 'você gastou R$ 812,40.', action: 'revise os pedidos.' })]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()[0]).toMatchObject({ title: 'Delivery passou', description: 'Você gastou R$ 812,40.', action: 'Revise os pedidos.' });
  });

  it('limita o resultado a 5 itens', async () => {
    const signals = Array.from({ length: 7 }, (_, i) => ({
      id: `large_expense:${i}`,
      kind: 'large_expense',
      severity: 'medium' as const,
      facts: { amountLabel: `R$ ${i},00` },
      target: 'transactions',
    }));
    mockAiResponse(signals.map((signal, i) => item({ signalId: signal.id, title: `Gasto ${i}` })));

    await service.generate('user-1', { ...CONTEXT, signals });

    expect(persistedItems()).toHaveLength(5);
    expect(persistedItems()[4]).toMatchObject({ title: 'Gasto 4' });
  });

  it('registra no log as contagens de descarte, sem prompt nem resposta crua', async () => {
    mockAiResponse([
      item(),
      item({ title: 'Repetido' }),
      item({ signalId: 'inventado' }),
      general({ title: 'Geral com 10%' }),
      general({ title: 'Geral A' }),
      general({ title: 'Geral B' }),
      { title: '' },
    ]);

    await service.generate('user-1', CONTEXT);

    const logged = (console.info as jest.Mock).mock.calls.map((call) => String(call[0])).join('\n');
    expect(logged).toContain('itens=2');
    expect(logged).toContain('invalidos=1');
    expect(logged).toContain('sinalDesconhecido=1');
    expect(logged).toContain('sinalRepetido=1');
    expect(logged).toContain('geralExcedente=1');
    expect(logged).toContain('geralComNumero=1');
    expect(logged).not.toContain('Delivery');
    expect(logged).not.toContain('Consultor');
  });
});

describe('FinancialInsightsService.generate — dica geral com número', () => {
  it.each([
    ['dígito no title', { title: 'Guarde 10% do salário' }],
    ['R$ na description', { description: 'Separe R$ por mês para a reserva.' }],
    ['dígito na action', { action: 'Crie 3 metas.' }],
  ])('descarta a dica geral com %s e mantém a próxima sem número', async (_caso, overrides) => {
    mockAiResponse([general({ title: 'Com número', ...overrides }), general({ title: 'Sem número' })]);

    await service.generate('user-1', ALL_GOOD_CONTEXT);

    expect(persistedItems().map((row) => row.title)).toEqual(['Sem número']);
  });

  it('não aplica a regra a itens com sinal (eles citam os facts)', async () => {
    mockAiResponse([item()]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()[0].description).toContain('R$ 812,40');
  });
});

describe('FinancialInsightsService.generate — tipo derivado do sinal', () => {
  it('ignora o tipo errado do modelo e grava o tipo coerente com o sinal', async () => {
    const context: InsightsContext = {
      ...CONTEXT,
      signals: [
        ...CONTEXT.signals,
        { id: 'spending_pace', kind: 'spending_pace', severity: 'high', facts: { paceLabel: '120%' }, target: 'analysis' },
      ],
    };
    mockAiResponse([
      item({ type: 'achievement' }),
      item({ signalId: 'good_savings_rate', title: 'Boa poupança', type: 'alert' }),
      item({ signalId: 'spending_pace', title: 'Ritmo alto', type: 'saving' }),
      general({ type: 'alert' }),
    ]);

    await service.generate('user-1', context);

    expect(persistedItems().map((row) => [row.title, row.type])).toEqual([
      ['Delivery passou do orçamento', 'saving'],
      ['Boa poupança', 'achievement'],
      ['Ritmo alto', 'alert'],
      ['Revise seus orçamentos', 'tip'],
    ]);
  });
});

describe('FinancialInsightsService.generate — itens do modelo', () => {
  it('remove cercas de markdown e aplica os defaults (signalId null, priority 2, sem action)', async () => {
    mockAiResponse('```json\n[{"title":"Dica","description":"Revise seus gastos"}]\n```');

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()).toEqual([
      expect.objectContaining({ title: 'Dica', type: 'tip', priority: 2, action: null, signalKind: null }),
    ]);
  });

  it.each([
    ['string numérica', '1', 1],
    ['acima da faixa', 7, 3],
    ['abaixo da faixa', 0, 1],
    ['decimal', 2.4, 2],
    ['texto', 'alta', 2],
    ['null', null, 2],
  ])('priority tolerante: %s', async (_caso, priority, expected) => {
    mockAiResponse([item({ priority })]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()[0].priority).toBe(expected);
  });

  it('aceita o tipo achievement e normaliza tipo desconhecido para tip', async () => {
    mockAiResponse([
      item({ signalId: 'good_savings_rate', type: ' Achievement ' }),
      item({ type: 'warning' }),
    ]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems().map((row) => row.type)).toEqual(['achievement', 'tip']);
  });

  it('action vazia vira null em vez de invalidar o item', async () => {
    mockAiResponse([item({ action: '   ' })]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems()[0]).toMatchObject({ title: 'Delivery passou do orçamento', action: null });
  });

  it('descarta item com title acima de 80 caracteres e mantém os válidos', async () => {
    mockAiResponse([item({ title: 'x'.repeat(81) }), item({ signalId: 'good_savings_rate', title: 'Ok' })]);

    await service.generate('user-1', CONTEXT);

    expect(persistedItems().map((row) => row.title)).toEqual(['Ok']);
  });

  it('devolve os insights gravados ordenados por priority e depois createdAt', async () => {
    const rows = [{ id: 'i1', title: 'A', priority: 1 }];
    findMany.mockResolvedValueOnce([]).mockResolvedValueOnce(rows);
    mockAiResponse([item()]);

    const result = await service.generate('user-1', CONTEXT);

    expect(deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    expect(findMany).toHaveBeenLastCalledWith({ where: { userId: 'user-1' }, orderBy: EXPECTED_ORDER });
    expect(result).toBe(rows);
  });
});

describe('FinancialInsightsService.generate — falhas', () => {
  it('lança InvalidAiResponseError quando nenhum item sobra após o filtro e preserva os anteriores', async () => {
    mockAiResponse([item({ signalId: 'inventado' }), { title: '', description: '' }]);

    const error = await service.generate('user-1', CONTEXT).catch((err: unknown) => err);

    expect(error).toBeInstanceOf(InvalidAiResponseError);
    expect(error).toMatchObject({ statusCode: 502, message: 'A IA devolveu uma resposta inválida. Tente novamente.' });
    expect(deleteMany).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });

  it.each([
    ['sem colchetes', 'não é JSON'],
    ['colchete sem fechamento', '[{"title":"x"'],
    ['JSON malformado', '[oops]'],
    ['conteúdo que não é array', ']1['],
    ['array vazio', '[]'],
  ])('lança InvalidAiResponseError: %s', async (_caso, text) => {
    mockAiResponse(text);

    await expect(service.generate('user-1', CONTEXT)).rejects.toBeInstanceOf(InvalidAiResponseError);
    expect(deleteMany).not.toHaveBeenCalled();
  });

  it('propaga o erro do aiAdapter sem apagar os insights anteriores', async () => {
    generateAi.mockRejectedValue(new Error('Todos os provedores de IA falharam'));

    await expect(service.generate('user-1', CONTEXT)).rejects.toThrow('Todos os provedores de IA falharam');
    expect(deleteMany).not.toHaveBeenCalled();
    expect(createMany).not.toHaveBeenCalled();
  });
});

describe('FinancialInsightsService.getRecent', () => {
  it('filtra pelo usuário e ordena por priority (nulos no fim) e depois createdAt', async () => {
    const rows = [{ id: 'id-1', userId: 'user-1', title: 'Tip A' }];
    findMany.mockResolvedValue(rows);

    const result = await service.getRecent('user-1');

    expect(findMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, orderBy: EXPECTED_ORDER });
    expect(result).toBe(rows);
  });
});
