jest.mock('../config/env', () => ({
  env: { CORE_FINANCE_SERVICE_URL: 'http://core.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import {
  CoreFinanceServiceClient,
  InvalidInsightsContextError,
  parseInsightsContext,
} from './core-finance-service.client';
import { runWithLogContext } from './logger-instance';

const client = new CoreFinanceServiceClient('http://core.test');

const PERIOD = {
  today: '2026-11-18',
  dayOfMonth: 18,
  daysInMonth: 30,
  focus: 'current_month',
  label: 'novembro de 2026 (dia 18 de 30)',
  from: '2026-11-01',
  to: '2026-11-30',
};

const SUMMARY = {
  income: 8000,
  expenses: 5200.5,
  net: 2799.5,
  savingsRatePercent: 35,
  projectedMonthExpenses: 8600,
  avgMonthlyExpenses: 7900,
  monthsOfHistory: 6,
  transactionCount: 84,
};

const BUDGET_SIGNAL = {
  id: 'budget_over:Delivery',
  kind: 'budget_over',
  severity: 'high',
  facts: { category: 'Delivery', spent: 812.4, spentLabel: 'R$ 812,40', limitLabel: 'R$ 600,00' },
  estimatedMonthlySavings: 212.4,
  target: 'budgets',
};

function mockFetchJson(body: unknown) {
  (global.fetch as jest.Mock).mockResolvedValue({ ok: true, json: async () => body });
}

beforeEach(() => {
  global.fetch = jest.fn();
});

describe('CoreFinanceServiceClient.getAnalyticsContext', () => {
  it('retorna o contexto e envia userId + service token + correlation id', async () => {
    const ctx = { period: PERIOD, summary: SUMMARY, signals: [BUDGET_SIGNAL] };
    mockFetchJson(ctx);
    const result = await runWithLogContext({ correlationId: 'correlation-core' }, async () => {
      return client.getAnalyticsContext('user-1');
    });
    expect(result).toEqual(ctx);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(String(url)).toContain('/internal/sync/analytics-context');
    expect(String(url)).toContain('userId=user-1');
    expect(opts.headers['x-service-token']).toBe('signed-internal-token');
    expect(opts.headers['x-correlation-id']).toBe('correlation-core');
  });

  it('lança erro quando resposta não é ok', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({ ok: false, status: 502 });
    await expect(client.getAnalyticsContext('user-1')).rejects.toThrow('returned 502');
  });

  it('recusa o contexto do core antigo (sem period e sem signals) com InvalidInsightsContextError', async () => {
    mockFetchJson({ summary: { totalIncome: 5000 }, subscriptions: [], budgets_variance: [], recent_transactions: [] });

    await expect(client.getAnalyticsContext('user-1')).rejects.toBeInstanceOf(InvalidInsightsContextError);
  });

  it('preserva campos extras de um contexto novo', async () => {
    mockFetchJson({ period: PERIOD, summary: SUMMARY, signals: [], extra: 'campo novo' });

    const result = await client.getAnalyticsContext('user-1');

    expect(result).toMatchObject({ extra: 'campo novo', signals: [] });
  });

  it('descarta sinal malformado e registra só a contagem no log', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    mockFetchJson({ period: PERIOD, signals: [BUDGET_SIGNAL, { id: 'quebrado', facts: 'x' }] });

    const result = await client.getAnalyticsContext('user-1');

    expect(result.signals).toEqual([BUDGET_SIGNAL]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0][0])).toContain('descartados=1');
    expect(String(warn.mock.calls[0][0])).not.toContain('quebrado');
    warn.mockRestore();
  });

  it('lança InvalidInsightsContextError quando o corpo não é um contexto', async () => {
    mockFetchJson(['não', 'é', 'objeto']);
    await expect(client.getAnalyticsContext('user-1')).rejects.toBeInstanceOf(InvalidInsightsContextError);
  });
});

describe('parseInsightsContext', () => {
  it('descarta sinais malformados um a um e mantém os válidos', () => {
    const { context, discardedSignals } = parseInsightsContext({
      period: PERIOD,
      summary: SUMMARY,
      signals: [
        BUDGET_SIGNAL,
        { id: 'sem-kind', severity: 'low', facts: {}, target: 'analysis' },
        { ...BUDGET_SIGNAL, id: 'severidade-errada', severity: 'urgente' },
        { ...BUDGET_SIGNAL, id: 'economia-negativa', estimatedMonthlySavings: -10 },
        { ...BUDGET_SIGNAL, id: 'facts-com-objeto', facts: { nested: { a: 1 } } },
        'lixo',
        { id: 'kind_novo:X', kind: 'kind_novo', severity: 'medium', facts: { valueLabel: 'R$ 1,00' }, target: 'analysis' },
      ],
    });

    expect(context.signals.map((signal) => signal.id)).toEqual(['budget_over:Delivery', 'kind_novo:X']);
    expect(discardedSignals).toBe(5);
  });

  it('aceita sinal sem estimatedMonthlySavings', () => {
    const { estimatedMonthlySavings: _omit, ...withoutSavings } = BUDGET_SIGNAL;
    const { context } = parseInsightsContext({ signals: [withoutSavings] });
    expect(context.signals[0].estimatedMonthlySavings).toBeUndefined();
  });

  it('tolera campos do summary e do period ausentes ou nulos', () => {
    const { context } = parseInsightsContext({
      period: { label: 'outubro de 2026 (mês fechado)', focus: 'last_closed_month' },
      summary: { income: 0, savingsRatePercent: null, projectedMonthExpenses: null },
    });
    expect(context.period?.label).toBe('outubro de 2026 (mês fechado)');
    expect(context.summary?.savingsRatePercent).toBeNull();
  });

  it.each([
    ['null', null],
    ['objeto vazio (sem period e sem signals)', {}],
    ['formato antigo', { summary: {}, subscriptions: [], budgets_variance: [], recent_transactions: [] }],
    ['string', 'contexto'],
    ['array', []],
    ['summary que não é objeto', { summary: 'x' }],
    ['period sem label', { period: { today: '2026-11-18' } }],
    ['signals que não é array', { signals: { a: 1 } }],
  ])('lança InvalidInsightsContextError: %s', (_caso, raw) => {
    expect(() => parseInsightsContext(raw)).toThrow(InvalidInsightsContextError);
  });
});
