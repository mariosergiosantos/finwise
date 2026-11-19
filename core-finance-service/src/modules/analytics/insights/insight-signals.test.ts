import type { IncomeBucket } from '../income-buckets';
import {
  MAX_SIGNALS,
  buildInsightSignals,
  formatBRL,
  formatPercent,
  type InsightSignal,
  type SignalInputs,
} from './insight-signals';

const bucket = (key: IncomeBucket['key'], amount: number, targetPct: number, income = 10000): IncomeBucket => ({
  key,
  amount,
  percent: income > 0 ? Math.round((amount / income) * 1000) / 10 : 0,
  targetPct,
  targetAmount: (income * targetPct) / 100,
  status: 'ok',
});

/** Mes "saudavel": nenhuma regra dispara. Cada teste muda so o que precisa. */
const base = (over: Partial<SignalInputs> = {}): SignalInputs => ({
  focus: 'current_month',
  dayOfMonth: 18,
  daysInMonth: 30,
  income: 10000,
  expenses: 8500,
  net: 1500,
  savingsRatePercent: 15,
  projectedMonthExpenses: 8800,
  avgMonthlyExpenses: 8000,
  budgets: [],
  categoryChanges: [],
  buckets: [bucket('essential', 5000, 50), bucket('lifestyle', 2500, 30), bucket('future', 1600, 20)],
  unclassifiedAmount: 0,
  subscriptions: [],
  merchants: [],
  goals: [],
  creditCards: [],
  recurringMonthlyExpenses: 2000,
  financingMonthlyPayments: 0,
  largestExpenses: [],
  totalBalance: 20000,
  investmentsValue: 10000,
  ...over,
});

/** Mes fechado: renda, saldo e fatias ja sao definitivos. */
const closed = { focus: 'last_closed_month' as const, projectedMonthExpenses: null };

const kinds = (signals: InsightSignal[]) => signals.map((signal) => signal.kind);
const byKind = (signals: InsightSignal[], kind: string) => signals.filter((signal) => signal.kind === kind);
const one = (signals: InsightSignal[], kind: string) => {
  const found = byKind(signals, kind);
  expect(found).toHaveLength(1);
  return found[0];
};

describe('formatacao', () => {
  it('formatBRL usa o padrao pt-BR com espaco comum', () => {
    expect(formatBRL(812.4)).toBe('R$ 812,40');
    expect(formatBRL(1234567.891)).toBe('R$ 1.234.567,89');
    expect(formatBRL(-50)).toBe('-R$ 50,00');
  });

  it('formatPercent mostra no maximo uma casa', () => {
    expect(formatPercent(35)).toBe('35%');
    expect(formatPercent(35.44)).toBe('35,4%');
  });
});

describe('buildInsightSignals', () => {
  it('mes saudavel nao gera sinal', () => {
    expect(buildInsightSignals(base())).toEqual([]);
  });

  it('usuario sem historico, sem renda e sem dados nao gera sinal nem quebra', () => {
    const signals = buildInsightSignals(base({
      income: 0,
      expenses: 0,
      net: 0,
      savingsRatePercent: null,
      projectedMonthExpenses: 0,
      avgMonthlyExpenses: null,
      buckets: [bucket('essential', 0, 50, 0), bucket('lifestyle', 0, 30, 0), bucket('future', 0, 20, 0)],
      recurringMonthlyExpenses: 0,
      totalBalance: 0,
      investmentsValue: 0,
    }));

    expect(signals).toEqual([]);
  });

  describe('budget_over', () => {
    it('orcamento estourado vira sinal high com o excesso como economia', () => {
      const signal = one(buildInsightSignals(base({
        budgets: [{ category: 'Mercado', budgetLimit: 600, actualSpent: 812.4, isOverBudget: true }],
      })), 'budget_over');

      expect(signal).toEqual({
        id: 'budget_over:Mercado',
        kind: 'budget_over',
        severity: 'high',
        target: 'budgets',
        estimatedMonthlySavings: 212.4,
        facts: {
          category: 'Mercado',
          limit: 600,
          limitLabel: 'R$ 600,00',
          spent: 812.4,
          spentLabel: 'R$ 812,40',
          excess: 212.4,
          excessLabel: 'R$ 212,40',
          percentUsed: 135.4,
          percentUsedLabel: '135,4%',
        },
      });
    });

    it('orcamento dentro do limite nao dispara', () => {
      const signals = buildInsightSignals(base({
        focus: 'last_closed_month',
        projectedMonthExpenses: null,
        budgets: [{ category: 'Mercado', budgetLimit: 600, actualSpent: 600, isOverBudget: false }],
      }));
      expect(signals).toEqual([]);
    });
  });

  describe('budget_at_risk', () => {
    it('projecao linear acima do limite no mes corrente vira medium', () => {
      // 400 em 18 dias -> 666,67 em 30 dias, acima de 600
      const signal = one(buildInsightSignals(base({
        budgets: [{ category: 'Lazer', budgetLimit: 600, actualSpent: 400, isOverBudget: false }],
      })), 'budget_at_risk');

      expect(signal).toMatchObject({
        id: 'budget_at_risk:Lazer',
        severity: 'medium',
        target: 'budgets',
        facts: { category: 'Lazer', limit: 600, spent: 400, projected: 666.67, projectedLabel: 'R$ 666,67' },
      });
      expect(signal.estimatedMonthlySavings).toBeUndefined();
    });

    it('projecao exatamente no limite nao dispara', () => {
      // 360 em 18 dias -> 600 em 30 dias
      const signals = buildInsightSignals(base({
        budgets: [{ category: 'Lazer', budgetLimit: 600, actualSpent: 360, isOverBudget: false }],
      }));
      expect(byKind(signals, 'budget_at_risk')).toEqual([]);
    });

    it('nao dispara no mes fechado', () => {
      const signals = buildInsightSignals(base({
        focus: 'last_closed_month',
        projectedMonthExpenses: null,
        budgets: [{ category: 'Lazer', budgetLimit: 600, actualSpent: 590, isOverBudget: false }],
      }));
      expect(byKind(signals, 'budget_at_risk')).toEqual([]);
    });

    it('antes do dia 15 a projecao nao vale (despesa fixa do comeco do mes infla a conta)', () => {
      const lazer = [{ category: 'Lazer', budgetLimit: 600, actualSpent: 400, isOverBudget: false }];
      expect(byKind(buildInsightSignals(base({ dayOfMonth: 14, budgets: lazer })), 'budget_at_risk')).toEqual([]);
      expect(one(buildInsightSignals(base({ dayOfMonth: 15, budgets: lazer })), 'budget_at_risk').facts.projected).toBe(800);
    });

    it('orcamento estourado nao gera tambem o risco', () => {
      const signals = buildInsightSignals(base({
        budgets: [{ category: 'Lazer', budgetLimit: 600, actualSpent: 700, isOverBudget: true }],
      }));
      expect(kinds(signals)).toEqual(['budget_over']);
    });
  });

  describe('category_spike', () => {
    it('no limite exato (25% da media e R$ 100) dispara medium', () => {
      const signal = one(buildInsightSignals(base({
        categoryChanges: [{ category: 'Restaurantes', current: 500, average: 400, delta: 100 }],
      })), 'category_spike');

      expect(signal).toMatchObject({
        id: 'category_spike:Restaurantes',
        severity: 'medium',
        target: 'analysis',
        facts: { category: 'Restaurantes', current: 500, average: 400, delta: 100, deltaLabel: 'R$ 100,00', deltaPercent: 25, deltaPercentLabel: '25%' },
      });
      // pico pode ser pontual (um conserto): nao vira economia mensal, que o ai-service anualiza
      expect(signal.estimatedMonthlySavings).toBeUndefined();
    });

    it('um centavo abaixo do limite nao dispara', () => {
      const signals = buildInsightSignals(base({
        categoryChanges: [{ category: 'Restaurantes', current: 499.99, average: 400, delta: 99.99 }],
      }));
      expect(signals).toEqual([]);
    });

    it('R$ 100 nao basta quando a media e alta (precisa de 25%)', () => {
      const signals = buildInsightSignals(base({
        categoryChanges: [{ category: 'Aluguel', current: 3100, average: 3000, delta: 100 }],
      }));
      expect(signals).toEqual([]);
    });

    it('vira high com 50% da media e pelo menos R$ 300', () => {
      const signal = one(buildInsightSignals(base({
        categoryChanges: [{ category: 'Compras', current: 900, average: 600, delta: 300 }],
      })), 'category_spike');
      expect(signal.severity).toBe('high');
    });

    it('50% da media mas abaixo de R$ 300 fica medium', () => {
      const signal = one(buildInsightSignals(base({
        categoryChanges: [{ category: 'Compras', current: 450, average: 200, delta: 250 }],
      })), 'category_spike');
      expect(signal.severity).toBe('medium');
    });

    it('categoria nova (media zero) nao dispara', () => {
      const signals = buildInsightSignals(base({
        categoryChanges: [{ category: 'Viagem', current: 2000, average: 0, delta: 2000 }],
      }));
      expect(signals).toEqual([]);
    });

    it('fica com os 3 maiores aumentos', () => {
      const signals = buildInsightSignals(base({
        categoryChanges: [
          { category: 'A', current: 300, average: 150, delta: 150 },
          { category: 'B', current: 600, average: 200, delta: 400 },
          { category: 'C', current: 400, average: 200, delta: 200 },
          { category: 'D', current: 500, average: 250, delta: 250 },
        ],
      }));
      expect(byKind(signals, 'category_spike').map((signal) => signal.facts.category)).toEqual(['B', 'D', 'C']);
    });
  });

  describe('category_drop', () => {
    const drop = { category: 'Delivery', current: 300, average: 400, delta: -100 };

    it('no mes fechado, queda no limite exato vira low (so a maior)', () => {
      const signals = buildInsightSignals(base({
        focus: 'last_closed_month',
        projectedMonthExpenses: null,
        categoryChanges: [drop, { category: 'Uber', current: 100, average: 600, delta: -500 }],
      }));

      const signal = one(signals, 'category_drop');
      expect(signal).toMatchObject({
        id: 'category_drop:Uber',
        severity: 'low',
        target: 'analysis',
        facts: { category: 'Uber', drop: 500, dropLabel: 'R$ 500,00', dropPercent: 83.3 },
      });
      expect(signal.estimatedMonthlySavings).toBeUndefined();
    });

    it('nao dispara no mes corrente', () => {
      expect(buildInsightSignals(base({ categoryChanges: [drop] }))).toEqual([]);
    });

    it('queda menor que o limite nao dispara', () => {
      const signals = buildInsightSignals(base({
        focus: 'last_closed_month',
        projectedMonthExpenses: null,
        categoryChanges: [{ category: 'Delivery', current: 300.01, average: 400, delta: -99.99 }],
      }));
      expect(signals).toEqual([]);
    });
  });

  describe('merchant_spike', () => {
    it('1,5x o mes anterior e R$ 150 a mais vira medium', () => {
      const signal = one(buildInsightSignals(base({
        merchants: [{ name: 'ifood', current: 450, previous: 300 }],
      })), 'merchant_spike');

      expect(signal).toMatchObject({
        id: 'merchant_spike:ifood',
        severity: 'medium',
        target: 'transactions',
        facts: { merchant: 'ifood', current: 450, previous: 300, delta: 150, deltaLabel: 'R$ 150,00', deltaPercent: 50 },
      });
    });

    it('abaixo de 1,5x ou de R$ 150 nao dispara; sem gasto anterior nao e alta', () => {
      const signals = buildInsightSignals(base({
        merchants: [
          { name: 'a', current: 449.99, previous: 300 },
          { name: 'b', current: 290, previous: 150 },
          { name: 'c', current: 900, previous: 0 },
        ],
      }));
      expect(signals).toEqual([]);
    });

    it('fica com as 2 maiores altas', () => {
      const signals = buildInsightSignals(base({
        merchants: [
          { name: 'a', current: 400, previous: 200 },
          { name: 'b', current: 1000, previous: 300 },
          { name: 'c', current: 600, previous: 200 },
        ],
      }));
      expect(byKind(signals, 'merchant_spike').map((signal) => signal.facts.merchant)).toEqual(['b', 'c']);
    });

    it('fonte indisponivel (null) nao gera sinal', () => {
      expect(buildInsightSignals(base({ merchants: null }))).toEqual([]);
    });
  });

  describe('assinaturas', () => {
    it('assinatura que subiu: economia = diferenca', () => {
      const signal = one(buildInsightSignals(base({
        subscriptions: [{ name: 'NETFLIX', lastAmount: 55.9, previousAmount: 44.9, status: 'increased' }],
      })), 'subscription_increased');

      expect(signal).toMatchObject({
        id: 'subscription_increased:NETFLIX',
        severity: 'medium',
        target: 'transactions',
        estimatedMonthlySavings: 11,
        facts: { name: 'NETFLIX', lastAmount: 55.9, lastAmountLabel: 'R$ 55,90', previousAmount: 44.9, increase: 11, increaseLabel: 'R$ 11,00' },
      });
    });

    it('assinatura duplicada: economia = ultimo valor', () => {
      const signal = one(buildInsightSignals(base({
        subscriptions: [{ name: 'SPOTIFY', lastAmount: 21.9, previousAmount: 21.9, status: 'duplicate' }],
      })), 'subscription_duplicate');

      expect(signal).toMatchObject({ id: 'subscription_duplicate:SPOTIFY', severity: 'medium', estimatedMonthlySavings: 21.9 });
    });

    it('3 ou mais assinaturas geram o total mensal e anual', () => {
      const signals = buildInsightSignals(base({
        subscriptions: [
          { name: 'A', lastAmount: 10, previousAmount: 10, status: 'active' },
          { name: 'B', lastAmount: 20.5, previousAmount: 20.5, status: 'active' },
          { name: 'C', lastAmount: 30, previousAmount: 25, status: 'increased' },
        ],
      }));

      expect(one(signals, 'subscriptions_total')).toMatchObject({
        id: 'subscriptions_total',
        severity: 'low',
        target: 'transactions',
        facts: { count: 3, monthlyTotal: 60.5, monthlyTotalLabel: 'R$ 60,50', annualTotal: 726, annualTotalLabel: 'R$ 726,00' },
      });
    });

    it('2 assinaturas ativas nao geram sinal', () => {
      const signals = buildInsightSignals(base({
        subscriptions: [
          { name: 'A', lastAmount: 10, previousAmount: 10, status: 'active' },
          { name: 'B', lastAmount: 20, previousAmount: 20, status: 'active' },
        ],
      }));
      expect(signals).toEqual([]);
    });
  });

  describe('plan_gap', () => {
    it('estilo de vida 5 p.p. acima da meta: medium, economia = excesso em R$', () => {
      const signal = one(buildInsightSignals(base({
        ...closed,
        buckets: [bucket('essential', 5000, 50), bucket('lifestyle', 3500, 30), bucket('future', 2000, 20)],
      })), 'plan_gap');

      expect(signal).toEqual({
        id: 'plan_gap:lifestyle',
        kind: 'plan_gap',
        severity: 'medium',
        target: 'analysis',
        estimatedMonthlySavings: 500,
        facts: {
          bucket: 'lifestyle',
          percent: 35,
          percentLabel: '35%',
          targetPct: 30,
          targetPctLabel: '30%',
          gapPoints: 5,
          gapPointsLabel: '5 p.p.',
          amount: 3500,
          amountLabel: 'R$ 3.500,00',
          targetAmount: 3000,
          targetAmountLabel: 'R$ 3.000,00',
          gap: 500,
          gapLabel: 'R$ 500,00',
        },
      });
    });

    it('essencial acima da meta nao traz economia; 4,9 p.p. nao dispara', () => {
      const signals = buildInsightSignals(base({
        ...closed,
        buckets: [bucket('essential', 5600, 50), bucket('lifestyle', 3490, 30), bucket('future', 2000, 20)],
      }));
      const signal = one(signals, 'plan_gap');
      expect(signal.id).toBe('plan_gap:essential');
      expect(signal.estimatedMonthlySavings).toBeUndefined();
      expect(signal.facts.gap).toBe(600);
    });

    it('futuro abaixo da meta em 5 p.p.: medium sem economia, gap = o que falta', () => {
      const signal = one(buildInsightSignals(base({
        ...closed,
        buckets: [bucket('essential', 5000, 50), bucket('lifestyle', 2500, 30), bucket('future', 1500, 20)],
      })), 'plan_gap');

      expect(signal).toMatchObject({ id: 'plan_gap:future', facts: { percent: 15, gapPoints: 5, gap: 500 } });
      expect(signal.estimatedMonthlySavings).toBeUndefined();
    });

    it('nenhuma das tres fatias sai no mes corrente (renda e gasto ainda parciais)', () => {
      const signals = buildInsightSignals(base({
        buckets: [bucket('essential', 6000, 50), bucket('lifestyle', 4000, 30), bucket('future', 0, 20)],
      }));
      expect(byKind(signals, 'plan_gap')).toEqual([]);
    });

    it('sem renda nao dispara', () => {
      const signals = buildInsightSignals(base({
        ...closed,
        income: 0,
        net: -8500,
        savingsRatePercent: null,
        buckets: [bucket('essential', 5000, 50, 0), bucket('lifestyle', 3500, 30, 0), bucket('future', 0, 20, 0)],
      }));
      expect(byKind(signals, 'plan_gap')).toEqual([]);
    });
  });

  describe('spending_pace', () => {
    // media 8000: 115% = 9200, 150% = 12000
    it('projecao acima de 150% da media vira high', () => {
      const signal = one(buildInsightSignals(base({ projectedMonthExpenses: 12000.01 })), 'spending_pace');
      expect(signal).toEqual({
        id: 'spending_pace',
        kind: 'spending_pace',
        severity: 'high',
        target: 'analysis',
        facts: {
          projected: 12000.01,
          projectedLabel: 'R$ 12.000,01',
          expensesSoFar: 8500,
          expensesSoFarLabel: 'R$ 8.500,00',
          average: 8000,
          averageLabel: 'R$ 8.000,00',
          aboveAverage: 4000.01,
          aboveAverageLabel: 'R$ 4.000,01',
          aboveAveragePercent: 50,
          aboveAveragePercentLabel: '50%',
          dayOfMonth: 18,
          daysInMonth: 30,
        },
      });
    });

    it('exatamente 150% fica medium; acima de 115% e medium', () => {
      expect(one(buildInsightSignals(base({ projectedMonthExpenses: 12000 })), 'spending_pace').severity).toBe('medium');
      expect(one(buildInsightSignals(base({ projectedMonthExpenses: 9200.01 })), 'spending_pace').severity).toBe('medium');
    });

    it('exatamente 115% da media nao dispara', () => {
      expect(buildInsightSignals(base({ projectedMonthExpenses: 9200 }))).toEqual([]);
    });

    it('nao compara com a renda parcial do mes: projecao acima da renda mas perto da media nao dispara', () => {
      const signals = buildInsightSignals(base({ income: 5000, net: -3500, savingsRatePercent: -70, projectedMonthExpenses: 9000 }));
      expect(byKind(signals, 'spending_pace')).toEqual([]);
    });

    it('sem media de gasto nao dispara', () => {
      expect(byKind(buildInsightSignals(base({ avgMonthlyExpenses: null, projectedMonthExpenses: 50000 })), 'spending_pace')).toEqual([]);
      expect(byKind(buildInsightSignals(base({ avgMonthlyExpenses: 0, projectedMonthExpenses: 50000 })), 'spending_pace')).toEqual([]);
    });

    it('so a partir do dia 15', () => {
      expect(byKind(buildInsightSignals(base({ dayOfMonth: 14, projectedMonthExpenses: 20000 })), 'spending_pace')).toEqual([]);
      expect(one(buildInsightSignals(base({ dayOfMonth: 15, projectedMonthExpenses: 20000 })), 'spending_pace').severity).toBe('high');
    });

    it('nao dispara no mes fechado', () => {
      const signals = buildInsightSignals(base({ focus: 'last_closed_month', projectedMonthExpenses: 20000 }));
      expect(byKind(signals, 'spending_pace')).toEqual([]);
    });
  });

  describe('negative_cashflow', () => {
    it('saldo negativo no mes fechado vira high', () => {
      const signal = one(buildInsightSignals(base({
        focus: 'last_closed_month',
        projectedMonthExpenses: null,
        expenses: 10250.5,
        net: -250.5,
        savingsRatePercent: -2.5,
      })), 'negative_cashflow');

      expect(signal).toMatchObject({
        id: 'negative_cashflow',
        severity: 'high',
        target: 'analysis',
        facts: { income: 10000, expenses: 10250.5, net: -250.5, deficit: 250.5, deficitLabel: 'R$ 250,50' },
      });
    });

    it('nao dispara no mes corrente nem com saldo zero', () => {
      expect(byKind(buildInsightSignals(base({ net: -100 })), 'negative_cashflow')).toEqual([]);
      expect(buildInsightSignals(base({ focus: 'last_closed_month', projectedMonthExpenses: null, net: 0 }))).toEqual([]);
    });
  });

  describe('metas', () => {
    const goal = (over: Record<string, unknown> = {}) => ({
      name: 'Viagem',
      percentage: 50,
      remaining: 5000,
      overdue: false,
      targetDate: '2027-06-30',
      requiredMonthlyContribution: 700,
      ...over,
    });

    it('meta vencida vira high', () => {
      const signal = one(buildInsightSignals(base({ goals: [goal({ overdue: true, targetDate: '2026-10-01' })] })), 'goal_overdue');
      expect(signal).toMatchObject({
        id: 'goal_overdue:Viagem',
        severity: 'high',
        target: 'goals',
        facts: { goal: 'Viagem', remaining: 5000, remainingLabel: 'R$ 5.000,00', targetDate: '2026-10-01', targetDateLabel: '01/10/2026', percentage: 50 },
      });
    });

    it('aporte necessario acima da capacidade mensal vira goal_behind medium', () => {
      const signal = one(buildInsightSignals(base({ ...closed, goals: [goal({ requiredMonthlyContribution: 1500.01 })] })), 'goal_behind');
      expect(signal).toMatchObject({
        id: 'goal_behind:Viagem',
        severity: 'medium',
        facts: { requiredMonthly: 1500.01, capacity: 1500, capacityLabel: 'R$ 1.500,00', shortfall: 0.01 },
      });
    });

    it('capacidade negativa conta como zero', () => {
      const signal = one(buildInsightSignals(base({ ...closed, net: -300, goals: [goal({ requiredMonthlyContribution: 50 })] })), 'goal_behind');
      expect(signal.facts.capacity).toBe(0);
    });

    it('aporte igual a capacidade nao atrasa; meta sem data nao atrasa', () => {
      const signals = buildInsightSignals(base({
        ...closed,
        goals: [goal({ requiredMonthlyContribution: 1500 }), goal({ name: 'Casa', requiredMonthlyContribution: undefined, targetDate: null })],
      }));
      expect(signals).toEqual([]);
    });

    it('no mes corrente nao ha goal_behind (o saldo do mes e parcial), mas vencida e quase la continuam', () => {
      const signals = buildInsightSignals(base({
        goals: [
          goal({ name: 'Atrasada', requiredMonthlyContribution: 3000 }),
          goal({ name: 'Quase', percentage: 95, requiredMonthlyContribution: 3000 }),
          goal({ name: 'Vencida', overdue: true }),
        ],
      }));
      expect(signals.map((signal) => signal.id)).toEqual(['goal_overdue:Vencida', 'goal_near:Quase']);
    });

    it('90% a 99,9% vira goal_near low; 100% nao', () => {
      const signals = buildInsightSignals(base({
        goals: [
          goal({ name: 'Carro', percentage: 90, requiredMonthlyContribution: 100 }),
          goal({ name: 'PC', percentage: 100, remaining: 0, requiredMonthlyContribution: undefined }),
        ],
      }));
      expect(one(signals, 'goal_near')).toMatchObject({ id: 'goal_near:Carro', severity: 'low', facts: { percentage: 90, percentageLabel: '90%' } });
    });

    it('no maximo 3 sinais de meta, os mais graves primeiro', () => {
      const signals = buildInsightSignals(base({
        ...closed,
        goals: [
          goal({ name: 'A', percentage: 95, requiredMonthlyContribution: 10 }),
          goal({ name: 'B', overdue: true }),
          goal({ name: 'C', requiredMonthlyContribution: 3000 }),
          goal({ name: 'D', overdue: true }),
        ],
      }));
      expect(signals.filter((signal) => signal.target === 'goals').map((signal) => signal.id)).toEqual([
        'goal_overdue:B',
        'goal_overdue:D',
        'goal_behind:C',
      ]);
    });
  });

  describe('card_limit_high', () => {
    it('80% do limite vira medium e 95% vira high', () => {
      const signals = buildInsightSignals(base({
        creditCards: [
          { name: 'Nubank', creditLimit: 1000, usedLimit: 800 },
          { name: 'Itau', creditLimit: 2000, usedLimit: 1900 },
          { name: 'Inter', creditLimit: 1000, usedLimit: 799.99 },
        ],
      }));

      expect(byKind(signals, 'card_limit_high')).toEqual([
        expect.objectContaining({ id: 'card_limit_high:Itau', severity: 'high', target: 'accounts' }),
        expect.objectContaining({
          id: 'card_limit_high:Nubank',
          severity: 'medium',
          facts: expect.objectContaining({ usedLimit: 800, creditLimit: 1000, percentUsed: 80, percentUsedLabel: '80%', availableLabel: 'R$ 200,00' }),
        }),
      ]);
    });

    it('pula cartao sem limite ou sem uso informado', () => {
      const signals = buildInsightSignals(base({
        creditCards: [
          { name: 'Manual', creditLimit: null, usedLimit: 900 },
          { name: 'Zero', creditLimit: 0, usedLimit: 10 },
          { name: 'SemUso', creditLimit: 1000, usedLimit: null },
        ],
      }));
      expect(signals).toEqual([]);
    });
  });

  describe('fixed_costs_high', () => {
    it('fixos + financiamentos acima de 50% da renda: medium', () => {
      const signal = one(buildInsightSignals(base({ recurringMonthlyExpenses: 3000, financingMonthlyPayments: 2000.01 })), 'fixed_costs_high');
      expect(signal).toMatchObject({
        id: 'fixed_costs_high',
        severity: 'medium',
        target: 'transactions',
        facts: { fixedCosts: 5000.01, recurring: 3000, financings: 2000.01, income: 10000, percentOfIncome: 50 },
      });
    });

    it('exatamente 50% nao dispara; acima de 70% vira high', () => {
      expect(buildInsightSignals(base({ recurringMonthlyExpenses: 5000 }))).toEqual([]);
      expect(one(buildInsightSignals(base({ recurringMonthlyExpenses: 7000.01 })), 'fixed_costs_high').severity).toBe('high');
    });

    it('sem renda ou sem as duas fontes nao dispara; uma fonte so ainda conta', () => {
      expect(byKind(buildInsightSignals(base({ income: 0, recurringMonthlyExpenses: 9000 })), 'fixed_costs_high')).toEqual([]);
      expect(buildInsightSignals(base({ recurringMonthlyExpenses: null, financingMonthlyPayments: null }))).toEqual([]);
      expect(one(buildInsightSignals(base({ recurringMonthlyExpenses: null, financingMonthlyPayments: 6000 })), 'fixed_costs_high').facts.recurring).toBe(0);
    });
  });

  describe('large_expense', () => {
    it('despesa com 20% do mes e pelo menos R$ 500 vira low (no maximo 2)', () => {
      const signals = buildInsightSignals(base({
        largestExpenses: [
          { description: 'Notebook', amount: 4000, date: '2026-11-03' },
          { description: 'Geladeira', amount: 2000, date: '2026-11-10' },
          { description: 'TV', amount: 1700, date: '2026-11-11' },
          { description: 'Mercado', amount: 1699.99, date: '2026-11-12' },
        ],
      }));

      expect(byKind(signals, 'large_expense')).toEqual([
        {
          id: 'large_expense:Notebook',
          kind: 'large_expense',
          severity: 'low',
          target: 'transactions',
          facts: { description: 'Notebook', amount: 4000, amountLabel: 'R$ 4.000,00', date: '2026-11-03', percentOfExpenses: 47.1, percentOfExpensesLabel: '47,1%' },
        },
        expect.objectContaining({ id: 'large_expense:Geladeira' }),
      ]);
    });

    it('despesa abaixo de R$ 500 nao dispara mesmo sendo grande parte do mes', () => {
      const signals = buildInsightSignals(base({ expenses: 1000, largestExpenses: [{ description: 'X', amount: 499.99, date: '2026-11-01' }] }));
      expect(byKind(signals, 'large_expense')).toEqual([]);
    });

    it('ids repetidos ganham sufixo para continuar unicos', () => {
      const signals = buildInsightSignals(base({
        largestExpenses: [
          { description: 'Pix', amount: 3000, date: '2026-11-03' },
          { description: 'Pix', amount: 2000, date: '2026-11-05' },
        ],
      }));
      expect(byKind(signals, 'large_expense').map((signal) => signal.id)).toEqual(['large_expense:Pix', 'large_expense:Pix#2']);
    });
  });

  describe('reserva de emergencia e dinheiro parado', () => {
    it('menos de 3 meses de gasto guardados: medium', () => {
      const signal = one(buildInsightSignals(base({ totalBalance: 15000, investmentsValue: 8999.99 })), 'emergency_reserve_low');
      expect(signal).toMatchObject({
        id: 'emergency_reserve_low',
        severity: 'medium',
        target: 'investments',
        facts: { reserve: 23999.99, reserveLabel: 'R$ 23.999,99', months: 3, average: 8000, targetReserve: 24000, targetReserveLabel: 'R$ 24.000,00' },
      });
    });

    it('menos de 1 mes: high; exatamente 3 meses nao dispara', () => {
      expect(one(buildInsightSignals(base({ totalBalance: 5000, investmentsValue: 2999.99 })), 'emergency_reserve_low').severity).toBe('high');
      expect(buildInsightSignals(base({ totalBalance: 14000, investmentsValue: 10000 }))).toEqual([]);
    });

    it('sem media de gasto ou sem uma das fontes nao avalia a reserva', () => {
      expect(buildInsightSignals(base({ avgMonthlyExpenses: null, totalBalance: 0, investmentsValue: 0 }))).toEqual([]);
      expect(buildInsightSignals(base({ totalBalance: 0, investmentsValue: null }))).toEqual([]);
    });

    it('saldo em conta acima de 6 meses de gasto: idle_cash low, sem reserva baixa', () => {
      const signals = buildInsightSignals(base({ totalBalance: 48000.01, investmentsValue: 0 }));
      expect(kinds(signals)).toEqual(['idle_cash']);
      expect(signals[0]).toMatchObject({ target: 'investments', facts: { totalBalance: 48000.01, months: 6, average: 8000 } });
    });

    it('exatamente 6 meses em conta nao e dinheiro parado', () => {
      expect(buildInsightSignals(base({ totalBalance: 48000, investmentsValue: null }))).toEqual([]);
    });
  });

  describe('unclassified_high', () => {
    it('15% das despesas sem tipo vira low', () => {
      const signal = one(buildInsightSignals(base({ expenses: 8000, unclassifiedAmount: 1200 })), 'unclassified_high');
      expect(signal).toMatchObject({
        id: 'unclassified_high',
        severity: 'low',
        target: 'analysis',
        facts: { amount: 1200, amountLabel: 'R$ 1.200,00', percentOfExpenses: 15, percentOfExpensesLabel: '15%' },
      });
    });

    it('abaixo de 15% ou sem despesas nao dispara', () => {
      expect(buildInsightSignals(base({ expenses: 8000, unclassifiedAmount: 1199.99 }))).toEqual([]);
      expect(byKind(buildInsightSignals(base({ expenses: 0, unclassifiedAmount: 0 })), 'unclassified_high')).toEqual([]);
    });
  });

  describe('good_savings_rate', () => {
    it('taxa de poupanca de 20% no mes fechado vira low; 19,9% nao', () => {
      expect(one(buildInsightSignals(base({ ...closed, savingsRatePercent: 20, net: 2000 })), 'good_savings_rate')).toMatchObject({
        id: 'good_savings_rate',
        severity: 'low',
        target: 'analysis',
        facts: { savingsRatePercent: 20, savingsRatePercentLabel: '20%', net: 2000, netLabel: 'R$ 2.000,00' },
      });
      expect(buildInsightSignals(base({ ...closed, savingsRatePercent: 19.9 }))).toEqual([]);
    });

    it('nao sai no mes corrente (a renda pode cair no comeco e o gasto vir depois)', () => {
      expect(buildInsightSignals(base({ savingsRatePercent: 60, net: 6000 }))).toEqual([]);
    });
  });

  describe('ordenacao e corte', () => {
    it('ordena por severidade e depois pela maior economia', () => {
      const signals = buildInsightSignals(base({
        ...closed,
        savingsRatePercent: 25,
        net: 2500,
        budgets: [
          { category: 'Mercado', budgetLimit: 600, actualSpent: 700, isOverBudget: true },
          { category: 'Lazer', budgetLimit: 100, actualSpent: 400, isOverBudget: true },
        ],
        subscriptions: [{ name: 'NETFLIX', lastAmount: 55.9, previousAmount: 44.9, status: 'increased' }],
        categoryChanges: [{ category: 'Restaurantes', current: 500, average: 400, delta: 100 }],
      }));

      expect(signals.map((signal) => signal.id)).toEqual([
        'budget_over:Lazer',
        'budget_over:Mercado',
        'subscription_increased:NETFLIX',
        'category_spike:Restaurantes',
        'good_savings_rate',
      ]);
    });

    it(`corta em ${MAX_SIGNALS}`, () => {
      const budgets = Array.from({ length: 20 }, (_, index) => ({
        category: `Cat ${index}`,
        budgetLimit: 100,
        actualSpent: 100 + index + 1,
        isOverBudget: true,
      }));
      const signals = buildInsightSignals(base({ budgets }));

      expect(signals).toHaveLength(MAX_SIGNALS);
      expect(signals[0].id).toBe('budget_over:Cat 19');
    });
  });
});
