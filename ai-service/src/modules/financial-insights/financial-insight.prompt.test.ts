import type { InsightsContext } from '../../lib/core-finance-service.client';
import { buildInsightsPrompt, selectInsightsPromptMode } from './financial-insight.prompt';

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
  summary: {
    income: 8000,
    expenses: 5200.5,
    net: 2799.5,
    savingsRatePercent: 35,
    projectedMonthExpenses: 8600,
    avgMonthlyExpenses: 7900,
    monthsOfHistory: 6,
    transactionCount: 84,
  },
  signals: [
    {
      id: 'budget_over:Delivery',
      kind: 'budget_over',
      severity: 'high',
      facts: { category: 'Delivery', spentLabel: 'R$ 812,40', limitLabel: 'R$ 600,00' },
      estimatedMonthlySavings: 212.4,
      target: 'budgets',
    },
    {
      id: 'good_savings_rate',
      kind: 'good_savings_rate',
      severity: 'low',
      facts: { savingsRatePercent: 35, savingsRateLabel: '35%' },
      target: 'analysis',
    },
  ],
};

describe('buildInsightsPrompt', () => {
  it('define o papel de consultor brasileiro, por "você", sem julgamento e sem indicar produto', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain('consultor financeiro brasileiro');
    expect(prompt).toContain('"você"');
    expect(prompt).toContain('sem julgamento');
    expect(prompt).toContain('moralismo');
    expect(prompt).toContain('Não indique produto financeiro, banco ou corretora');
    expect(prompt).toContain('aplicação de liquidez diária');
  });

  it('informa o período e avisa que o mês corrente ainda está em andamento', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain('novembro de 2026 (dia 18 de 30)');
    expect(prompt).toContain('mês ainda está em andamento');
    expect(prompt).toContain('parciais');
  });

  it('não fala em mês em andamento quando o foco é o último mês fechado', () => {
    const prompt = buildInsightsPrompt({
      context: { ...CONTEXT, period: { label: 'outubro de 2026 (mês fechado)', focus: 'last_closed_month' } },
      previousTitles: [],
    });

    expect(prompt).toContain('outubro de 2026 (mês fechado)');
    expect(prompt).not.toContain('mês ainda está em andamento');
  });

  it('passa o summary e os sinais em JSON compacto, sem a economia estimada', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain(JSON.stringify(CONTEXT.summary));
    expect(prompt).toContain(
      JSON.stringify({
        id: 'budget_over:Delivery',
        kind: 'budget_over',
        severity: 'high',
        hasSavings: true,
        facts: { category: 'Delivery', spentLabel: 'R$ 812,40', limitLabel: 'R$ 600,00' },
        target: 'budgets',
      }),
    );
    expect(prompt).toContain('"id":"good_savings_rate","kind":"good_savings_rate","severity":"low","hasSavings":false');
    expect(prompt).not.toContain('estimatedMonthlySavings');
    expect(prompt).not.toContain('212.4');
  });

  it('omite o resumo quando o contexto não tem summary', () => {
    const { summary: _omit, ...withoutSummary } = CONTEXT;
    const prompt = buildInsightsPrompt({ context: withoutSummary, previousTitles: [] });

    expect(prompt).not.toContain('Resumo do período');
    expect(prompt).toContain('Sinais calculados pelo sistema');
  });

  it('traz as regras de escolha, de valores copiados e de signalId', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain('de 3 a 5 insights');
    expect(prompt).toContain('No máximo 1 insight de reforço positivo');
    expect(prompt).toContain('good_savings_rate, category_drop ou goal_near');
    expect(prompt).toContain('No máximo 1 insight por sinal');
    expect(prompt).toContain('COPIADO');
    expect(prompt).toContain('"Label"');
    expect(prompt).toContain('Nunca calcule, some, arredonde nem invente valores');
    expect(prompt).toContain('no máximo 1 item com "signalId": null');
  });

  it('manda seguir a ordem dos sinais, cobrir todo high e só usar saving com hasSavings', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain('Os sinais já vêm em ordem de relevância');
    expect(prompt).toContain('comece pelos primeiros');
    expect(prompt).toContain('Todo sinal com severity "high" vira um insight (até o limite de 5)');
    expect(prompt).toContain('"saving" só vale para sinal com "hasSavings": true');
  });

  it('com 5 ou mais sinais pede 4 ou 5 insights', () => {
    const signals = Array.from({ length: 5 }, (_, i) => ({
      id: `large_expense:${i}`,
      kind: 'large_expense',
      severity: 'medium' as const,
      facts: { amountLabel: 'R$ 1,00' },
      target: 'transactions',
    }));

    const prompt = buildInsightsPrompt({ context: { ...CONTEXT, signals }, previousTitles: [] });

    expect(prompt).toContain('Devolva 4 ou 5 insights');
    expect(prompt).not.toContain('de 3 a 5 insights');
  });

  it('pede SOMENTE um array JSON com os tipos e o mapeamento', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });

    expect(prompt).toContain('SOMENTE um array JSON');
    for (const type of ['"saving"', '"alert"', '"tip"', '"achievement"']) {
      expect(prompt).toContain(type);
    }
    expect(prompt).toContain('até 60 caracteres');
    expect(prompt).toContain('até 220 caracteres');
    expect(prompt).toContain('até 140 caracteres');
    expect(prompt).toContain('reforço positivo → "achievement"');
  });

  it('lista os títulos anteriores para evitar repetição', () => {
    const prompt = buildInsightsPrompt({
      context: CONTEXT,
      previousTitles: ['Delivery acima do orçamento', 'Boa taxa de poupança'],
    });

    expect(prompt).toContain('"Delivery acima do orçamento"');
    expect(prompt).toContain('"Boa taxa de poupança"');
    expect(prompt).toContain('Evite repetir');
  });

  it('não menciona títulos anteriores quando não há nenhum', () => {
    const prompt = buildInsightsPrompt({ context: CONTEXT, previousTitles: [] });
    expect(prompt).not.toContain('Títulos dos insights anteriores');
  });

  it('sem sinais, pede 2 ou 3 dicas de primeiros passos sem números e com signalId null', () => {
    const prompt = buildInsightsPrompt({ context: { signals: [] }, previousTitles: ['Antigo'] });

    expect(prompt).toContain('consultor financeiro brasileiro');
    expect(prompt).toContain('2 ou 3 dicas de primeiros passos');
    expect(prompt).toContain('categorizar');
    expect(prompt).toContain('orçamento');
    expect(prompt).toContain('meta');
    expect(prompt).toContain('"signalId": null');
    expect(prompt).toContain('sem números');
    expect(prompt).toContain('SOMENTE um array JSON');
    expect(prompt).not.toContain('Sinais calculados');
    expect(prompt).not.toContain('Período analisado');
  });

  it.each([
    ['monthsOfHistory < 2', { monthsOfHistory: 1, transactionCount: 30 }],
    ['transactionCount = 0', { monthsOfHistory: 6, transactionCount: 0 }],
  ])('sem sinais e com poucos dados (%s), usa primeiros passos', (_caso, summary) => {
    const context = { ...CONTEXT, summary, signals: [] };

    expect(selectInsightsPromptMode(context)).toBe('first_steps');
    expect(buildInsightsPrompt({ context, previousTitles: [] })).toContain('primeiros passos');
  });

  it('sem sinais e com histórico, usa o modo "tudo em ordem" sem dizer que faltam dados', () => {
    const context = { ...CONTEXT, summary: { monthsOfHistory: 6, transactionCount: 84 }, signals: [] };

    const prompt = buildInsightsPrompt({ context, previousTitles: [] });

    expect(selectInsightsPromptMode(context)).toBe('maintenance');
    expect(prompt).toContain('consultor financeiro brasileiro');
    expect(prompt).toContain('está tudo em ordem');
    expect(prompt).toContain('2 ou 3 dicas de manutenção');
    expect(prompt).toContain('"signalId": null');
    expect(prompt).toContain('sem números');
    expect(prompt).toContain('Não diga que faltam dados');
    expect(prompt).toContain('SOMENTE um array JSON');
    expect(prompt).toContain('novembro de 2026 (dia 18 de 30)');
    expect(prompt).not.toContain('primeiros passos');
    expect(prompt).not.toContain('poucos dados');
    expect(prompt).not.toContain('Sinais calculados');
  });

  it('com sinais o modo é signals, mesmo com pouco histórico', () => {
    expect(selectInsightsPromptMode({ ...CONTEXT, summary: { monthsOfHistory: 0 } })).toBe('signals');
  });

  it('sem sinais e sem summary, usa primeiros passos', () => {
    expect(selectInsightsPromptMode({ signals: [] })).toBe('first_steps');
  });

  it('sem sinais mas com período, ainda informa o período', () => {
    const prompt = buildInsightsPrompt({
      context: { period: { label: 'novembro de 2026 (dia 3 de 30)', focus: 'current_month' }, signals: [] },
      previousTitles: [],
    });

    expect(prompt).toContain('Período analisado: novembro de 2026 (dia 3 de 30).');
  });
});
