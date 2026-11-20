import type { InsightSignal } from '../../lib/core-finance-service.client';
import { POSITIVE_SIGNAL_KINDS, resolveInsightType, signalHasSavings } from './financial-insight.type';

function signal(overrides: Partial<InsightSignal> = {}): InsightSignal {
  return {
    id: 'budget_over:Delivery',
    kind: 'budget_over',
    severity: 'high',
    facts: { spentLabel: 'R$ 812,40' },
    estimatedMonthlySavings: 212.4,
    target: 'budgets',
    ...overrides,
  };
}

const NO_SAVINGS = { estimatedMonthlySavings: undefined };

describe('signalHasSavings', () => {
  it.each([
    [212.4, true],
    [0.01, true],
    [0, false],
    [undefined, false],
  ])('estimatedMonthlySavings %s → %s', (value, expected) => {
    expect(signalHasSavings(signal({ estimatedMonthlySavings: value }))).toBe(expected);
  });
});

describe('resolveInsightType', () => {
  it('item sem sinal é sempre tip', () => {
    for (const type of ['saving', 'alert', 'tip', 'achievement'] as const) {
      expect(resolveInsightType(type, null)).toBe('tip');
    }
  });

  it.each(POSITIVE_SIGNAL_KINDS.map((kind) => [kind]))('kind de reforço %s é sempre achievement', (kind) => {
    for (const type of ['saving', 'alert', 'tip', 'achievement'] as const) {
      expect(resolveInsightType(type, signal({ kind, severity: 'low' }))).toBe('achievement');
    }
  });

  it('alert e tip ficam como o modelo mandou', () => {
    expect(resolveInsightType('alert', signal({ severity: 'low' }))).toBe('alert');
    expect(resolveInsightType('tip', signal({ severity: 'high' }))).toBe('tip');
  });

  it('saving vale só quando o sinal tem economia', () => {
    expect(resolveInsightType('saving', signal())).toBe('saving');
    expect(resolveInsightType('saving', signal({ ...NO_SAVINGS, severity: 'high' }))).toBe('alert');
    expect(resolveInsightType('saving', signal({ ...NO_SAVINGS, severity: 'medium' }))).toBe('tip');
    expect(resolveInsightType('saving', signal({ estimatedMonthlySavings: 0, severity: 'low' }))).toBe('tip');
  });

  it('achievement é proibido nos demais kinds e cai na mesma regra', () => {
    expect(resolveInsightType('achievement', signal())).toBe('saving');
    expect(resolveInsightType('achievement', signal({ ...NO_SAVINGS, severity: 'high' }))).toBe('alert');
    expect(resolveInsightType('achievement', signal({ ...NO_SAVINGS, severity: 'medium' }))).toBe('tip');
  });
});
