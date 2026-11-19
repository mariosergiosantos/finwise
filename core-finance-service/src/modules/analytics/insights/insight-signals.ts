import type { IncomeBucket } from '../income-buckets';

/**
 * Sinais deterministicos dos insights de IA. Todo numero e todo achado sao calculados AQUI; o
 * modelo (no ai-service) so escolhe, prioriza e redige. A economia em R$ vem do sinal, nunca do
 * modelo. Funcoes puras: recebem os numeros ja calculados e devolvem os sinais.
 *
 * Contrato: docs/superpowers/plans/2026-11-18-insights-mais-valor.md ("Contrato 1" e "Regras por foco").
 *
 * No mes corrente renda, saldo e fatias sao parciais: as regras que dependem deles (plano, taxa de
 * poupanca, meta atrasada) so rodam no mes fechado, e as projecoes lineares so a partir do dia 15.
 */

// ─── Limites ──────────────────────────────────────────────────────────────────

export const MAX_SIGNALS = 15;

/**
 * Primeiro dia em que a projecao linear do mes (gasto / dia * dias do mes) vale. Antes disso a
 * despesa fixa do comeco do mes (aluguel no dia 1) infla a conta: no dia 10 ela triplica.
 */
export const PROJECTION_MIN_DAY = 15;

const CATEGORY_SPIKE_MIN_RATIO = 0.25;
const CATEGORY_SPIKE_MIN_AMOUNT = 100;
const CATEGORY_SPIKE_HIGH_RATIO = 0.5;
const CATEGORY_SPIKE_HIGH_AMOUNT = 300;
const MAX_CATEGORY_SPIKES = 3;

const CATEGORY_DROP_MIN_RATIO = 0.25;
const CATEGORY_DROP_MIN_AMOUNT = 100;
const MAX_CATEGORY_DROPS = 1;

const MERCHANT_SPIKE_RATIO = 1.5;
const MERCHANT_SPIKE_MIN_DELTA = 150;
const MAX_MERCHANT_SPIKES = 2;

const SUBSCRIPTIONS_TOTAL_MIN_COUNT = 3;

/** Distancia minima, em pontos percentuais, entre a fatia e a meta do plano. */
const PLAN_GAP_MIN_POINTS = 5;

/** Projecao do mes contra a media dos meses anteriores, em % da media. */
const SPENDING_PACE_MEDIUM_PERCENT = 115;
const SPENDING_PACE_HIGH_PERCENT = 150;

const MAX_GOAL_SIGNALS = 3;
const GOAL_NEAR_MIN_PERCENT = 90;

const CARD_LIMIT_MEDIUM_PERCENT = 80;
const CARD_LIMIT_HIGH_PERCENT = 95;

const FIXED_COSTS_MEDIUM_PERCENT = 50;
const FIXED_COSTS_HIGH_PERCENT = 70;

const LARGE_EXPENSE_MIN_SHARE_PERCENT = 20;
const LARGE_EXPENSE_MIN_AMOUNT = 500;
const MAX_LARGE_EXPENSES = 2;

const EMERGENCY_RESERVE_MONTHS = 3;
const EMERGENCY_RESERVE_CRITICAL_MONTHS = 1;
const IDLE_CASH_MONTHS = 6;

const UNCLASSIFIED_MIN_SHARE_PERCENT = 15;
const GOOD_SAVINGS_RATE_PERCENT = 20;

// ─── Tipos do contrato ────────────────────────────────────────────────────────

export type InsightSignalKind =
  | 'budget_over' | 'budget_at_risk'
  | 'category_spike' | 'category_drop' | 'merchant_spike'
  | 'subscription_increased' | 'subscription_duplicate' | 'subscriptions_total'
  | 'plan_gap' | 'spending_pace' | 'negative_cashflow'
  | 'goal_behind' | 'goal_overdue' | 'goal_near'
  | 'card_limit_high' | 'fixed_costs_high' | 'large_expense'
  | 'emergency_reserve_low' | 'idle_cash'
  | 'unclassified_high' | 'good_savings_rate';

export type InsightTarget = 'budgets' | 'analysis' | 'goals' | 'accounts' | 'transactions' | 'investments' | 'financings';

export type InsightSeverity = 'high' | 'medium' | 'low';

export type InsightFocus = 'current_month' | 'last_closed_month';

export interface InsightSignal {
  /** Estavel e unico no contexto: `${kind}` ou `${kind}:${nome}`. */
  id: string;
  kind: InsightSignalKind;
  severity: InsightSeverity;
  /** Numeros crus e as versoes formatadas em pt-BR (`spent` e `spentLabel`). */
  facts: Record<string, string | number>;
  /** Reais por mes, so quando ha economia concreta. */
  estimatedMonthlySavings?: number;
  target: InsightTarget;
}

export interface InsightsContext {
  period: {
    today: string;
    dayOfMonth: number;
    daysInMonth: number;
    focus: InsightFocus;
    label: string;
    from: string;
    to: string;
  };
  summary: {
    income: number;
    expenses: number;
    net: number;
    savingsRatePercent: number | null;
    projectedMonthExpenses: number | null;
    avgMonthlyExpenses: number | null;
    monthsOfHistory: number;
    transactionCount: number;
  };
  signals: InsightSignal[];
}

// ─── Entradas ─────────────────────────────────────────────────────────────────

export interface BudgetInput {
  category: string;
  budgetLimit: number;
  actualSpent: number;
  isOverBudget: boolean;
}

export interface CategoryChangeInput {
  category: string;
  current: number;
  average: number;
  delta: number;
}

export interface SubscriptionInput {
  name: string;
  lastAmount: number;
  previousAmount: number;
  status: 'active' | 'increased' | 'duplicate' | string;
}

export interface MerchantInput {
  name: string;
  current: number;
  previous: number;
}

export interface GoalInput {
  name: string;
  percentage: number;
  remaining: number;
  overdue: boolean;
  targetDate: string | null;
  requiredMonthlyContribution?: number;
}

export interface CardInput {
  name: string;
  creditLimit: number | null;
  usedLimit: number | null;
}

export interface ExpenseInput {
  description: string;
  amount: number;
  date: string | null;
}

/**
 * Numeros do mes analisado. `null` numa fonte secundaria (investimentos, cartoes...) quer dizer
 * "indisponivel": as regras que dependem dela nao rodam, em vez de rodar com zero.
 */
export interface SignalInputs {
  focus: InsightFocus;
  dayOfMonth: number;
  daysInMonth: number;
  income: number;
  expenses: number;
  net: number;
  savingsRatePercent: number | null;
  projectedMonthExpenses: number | null;
  avgMonthlyExpenses: number | null;
  budgets: BudgetInput[];
  categoryChanges: CategoryChangeInput[];
  buckets: IncomeBucket[];
  unclassifiedAmount: number;
  subscriptions: SubscriptionInput[];
  merchants: MerchantInput[] | null;
  goals: GoalInput[] | null;
  creditCards: CardInput[] | null;
  recurringMonthlyExpenses: number | null;
  financingMonthlyPayments: number | null;
  largestExpenses: ExpenseInput[] | null;
  totalBalance: number | null;
  investmentsValue: number | null;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export const toCents = (value: number): number => Math.round(value * 100);
export const fromCents = (cents: number): number => cents / 100;
export const round2 = (value: number): number => fromCents(toCents(value));
export const round1 = (value: number): number => Math.round(value * 10) / 10;

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const decimal1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** "R$ 812,40" (com espaco comum: o Intl usa espaco nao separavel). */
export const formatBRL = (value: number): string => brl.format(round2(value)).replace(/\s/g, ' ');
export const formatPercent = (value: number): string => `${decimal1.format(round1(value))}%`;
const formatPoints = (value: number): string => `${decimal1.format(round1(value))} p.p.`;

type Facts = Record<string, string | number>;

function money(values: Record<string, number>): Facts {
  const facts: Facts = {};
  for (const [key, value] of Object.entries(values)) {
    facts[key] = round2(value);
    facts[`${key}Label`] = formatBRL(value);
  }
  return facts;
}

function percent(values: Record<string, number>): Facts {
  const facts: Facts = {};
  for (const [key, value] of Object.entries(values)) {
    facts[key] = round1(value);
    facts[`${key}Label`] = formatPercent(value);
  }
  return facts;
}

const SEVERITY_RANK: Record<InsightSeverity, number> = { high: 0, medium: 1, low: 2 };

function bySeverityThenSavings(a: InsightSignal, b: InsightSignal): number {
  return SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
    || (b.estimatedMonthlySavings ?? 0) - (a.estimatedMonthlySavings ?? 0);
}

function signal(
  kind: InsightSignalKind,
  name: string | null,
  severity: InsightSeverity,
  target: InsightTarget,
  facts: Facts,
  savings?: number,
): InsightSignal {
  return {
    id: name === null ? kind : `${kind}:${name}`,
    kind,
    severity,
    facts,
    ...(savings !== undefined && savings > 0 ? { estimatedMonthlySavings: round2(savings) } : {}),
    target,
  };
}

// ─── Regras ───────────────────────────────────────────────────────────────────

function budgetSignals(input: SignalInputs): InsightSignal[] {
  const signals: InsightSignal[] = [];

  for (const budget of input.budgets) {
    const limit = budget.budgetLimit;
    const spent = budget.actualSpent;

    if (budget.isOverBudget) {
      const excess = fromCents(toCents(spent) - toCents(limit));
      signals.push(signal('budget_over', budget.category, 'high', 'budgets', {
        category: budget.category,
        ...money({ limit, spent, excess }),
        ...(limit > 0 ? percent({ percentUsed: (spent / limit) * 100 }) : {}),
      }, excess));
      continue;
    }

    if (input.focus !== 'current_month' || input.dayOfMonth < PROJECTION_MIN_DAY || limit <= 0) continue;

    const projected = round2((spent / input.dayOfMonth) * input.daysInMonth);
    if (projected > limit) {
      signals.push(signal('budget_at_risk', budget.category, 'medium', 'budgets', {
        category: budget.category,
        ...money({ limit, spent, projected }),
        ...percent({ percentUsed: (spent / limit) * 100 }),
        dayOfMonth: input.dayOfMonth,
        daysInMonth: input.daysInMonth,
      }));
    }
  }

  return signals;
}

function categorySignals(input: SignalInputs): InsightSignal[] {
  const spikes = input.categoryChanges
    .filter((change) => {
      const average = toCents(change.average);
      const delta = toCents(change.delta);
      return average > 0 && delta >= Math.max(average * CATEGORY_SPIKE_MIN_RATIO, CATEGORY_SPIKE_MIN_AMOUNT * 100);
    })
    .sort((a, b) => b.delta - a.delta)
    .slice(0, MAX_CATEGORY_SPIKES)
    .map((change) => {
      const average = toCents(change.average);
      const delta = toCents(change.delta);
      const high = delta >= average * CATEGORY_SPIKE_HIGH_RATIO && delta >= CATEGORY_SPIKE_HIGH_AMOUNT * 100;

      return signal('category_spike', change.category, high ? 'high' : 'medium', 'analysis', {
        category: change.category,
        ...money({ current: change.current, average: change.average, delta: change.delta }),
        ...percent({ deltaPercent: (delta / average) * 100 }),
      });
      // Sem estimatedMonthlySavings: o pico pode ser pontual (um conserto) e o ai-service anualiza a economia.
    });

  if (input.focus !== 'last_closed_month') return spikes;

  const drops = input.categoryChanges
    .filter((change) => {
      const average = toCents(change.average);
      const drop = -toCents(change.delta);
      return average > 0 && drop >= Math.max(average * CATEGORY_DROP_MIN_RATIO, CATEGORY_DROP_MIN_AMOUNT * 100);
    })
    .sort((a, b) => a.delta - b.delta)
    .slice(0, MAX_CATEGORY_DROPS)
    .map((change) => signal('category_drop', change.category, 'low', 'analysis', {
      category: change.category,
      ...money({ current: change.current, average: change.average, drop: -change.delta }),
      ...percent({ dropPercent: (-change.delta / change.average) * 100 }),
    }));

  return [...spikes, ...drops];
}

function merchantSignals(input: SignalInputs): InsightSignal[] {
  if (!input.merchants) return [];

  return input.merchants
    .map((merchant) => ({ ...merchant, deltaCents: toCents(merchant.current) - toCents(merchant.previous) }))
    // Sem gasto no mes anterior nao e "alta": compra nova e avulsa fica com o large_expense.
    .filter((merchant) => merchant.previous > 0
      && toCents(merchant.current) >= toCents(merchant.previous) * MERCHANT_SPIKE_RATIO
      && merchant.deltaCents >= MERCHANT_SPIKE_MIN_DELTA * 100)
    .sort((a, b) => b.deltaCents - a.deltaCents)
    .slice(0, MAX_MERCHANT_SPIKES)
    .map((merchant) => signal('merchant_spike', merchant.name, 'medium', 'transactions', {
      merchant: merchant.name,
      ...money({ current: merchant.current, previous: merchant.previous, delta: fromCents(merchant.deltaCents) }),
      ...percent({ deltaPercent: (merchant.deltaCents / toCents(merchant.previous)) * 100 }),
    }));
}

function subscriptionSignals(input: SignalInputs): InsightSignal[] {
  const signals: InsightSignal[] = [];

  for (const subscription of input.subscriptions) {
    if (subscription.status === 'increased') {
      const increase = fromCents(toCents(subscription.lastAmount) - toCents(subscription.previousAmount));
      signals.push(signal('subscription_increased', subscription.name, 'medium', 'transactions', {
        name: subscription.name,
        ...money({ lastAmount: subscription.lastAmount, previousAmount: subscription.previousAmount, increase }),
      }, increase));
    } else if (subscription.status === 'duplicate') {
      signals.push(signal('subscription_duplicate', subscription.name, 'medium', 'transactions', {
        name: subscription.name,
        ...money({ lastAmount: subscription.lastAmount }),
      }, subscription.lastAmount));
    }
  }

  if (input.subscriptions.length >= SUBSCRIPTIONS_TOTAL_MIN_COUNT) {
    const monthlyCents = input.subscriptions.reduce((sum, subscription) => sum + toCents(subscription.lastAmount), 0);
    signals.push(signal('subscriptions_total', null, 'low', 'transactions', {
      count: input.subscriptions.length,
      ...money({ monthlyTotal: fromCents(monthlyCents), annualTotal: fromCents(monthlyCents * 12) }),
    }));
  }

  return signals;
}

function planGapSignals(input: SignalInputs): InsightSignal[] {
  if (input.focus !== 'last_closed_month' || input.income <= 0) return [];

  const signals: InsightSignal[] = [];
  for (const bucket of input.buckets) {
    const isFloor = bucket.key === 'future';
    const gapPoints = round1(isFloor ? bucket.targetPct - bucket.percent : bucket.percent - bucket.targetPct);
    if (gapPoints < PLAN_GAP_MIN_POINTS) continue;

    const targetAmount = (input.income * bucket.targetPct) / 100;
    const gap = isFloor ? round2(targetAmount - bucket.amount) : round2(bucket.amount - targetAmount);

    signals.push(signal('plan_gap', bucket.key, 'medium', 'analysis', {
      bucket: bucket.key,
      ...percent({ percent: bucket.percent, targetPct: bucket.targetPct }),
      gapPoints,
      gapPointsLabel: formatPoints(gapPoints),
      ...money({ amount: bucket.amount, targetAmount, gap }),
    }, bucket.key === 'lifestyle' ? gap : undefined));
  }

  return signals;
}

function cashflowSignals(input: SignalInputs): InsightSignal[] {
  const signals: InsightSignal[] = [];
  const projected = input.projectedMonthExpenses;
  const average = input.avgMonthlyExpenses;

  // So contra a media dos meses anteriores: a renda do mes corrente ainda e parcial.
  if (input.focus === 'current_month' && input.dayOfMonth >= PROJECTION_MIN_DAY && projected !== null && average !== null && average > 0) {
    const projectedCents = toCents(projected);
    const averageCents = toCents(average);
    const severity: InsightSeverity | null =
      projectedCents * 100 > averageCents * SPENDING_PACE_HIGH_PERCENT ? 'high'
        : projectedCents * 100 > averageCents * SPENDING_PACE_MEDIUM_PERCENT ? 'medium'
          : null;

    if (severity) {
      signals.push(signal('spending_pace', null, severity, 'analysis', {
        ...money({ projected, expensesSoFar: input.expenses, average, aboveAverage: fromCents(projectedCents - averageCents) }),
        ...percent({ aboveAveragePercent: ((projectedCents - averageCents) / averageCents) * 100 }),
        dayOfMonth: input.dayOfMonth,
        daysInMonth: input.daysInMonth,
      }));
    }
  }

  if (input.focus === 'last_closed_month' && input.net < 0) {
    signals.push(signal('negative_cashflow', null, 'high', 'analysis', {
      ...money({ income: input.income, expenses: input.expenses, net: input.net, deficit: -input.net }),
    }));
  }

  return signals;
}

function goalSignals(input: SignalInputs): InsightSignal[] {
  if (!input.goals) return [];

  // Capacidade = saldo do mes, que so e definitivo no mes fechado (goal_behind so roda nele).
  const capacity = Math.max(0, input.net);
  const signals: InsightSignal[] = [];

  for (const goal of input.goals) {
    const base: Facts = {
      goal: goal.name,
      ...money({ remaining: goal.remaining }),
      ...percent({ percentage: goal.percentage }),
      ...(goal.targetDate ? { targetDate: goal.targetDate, targetDateLabel: formatDateBR(goal.targetDate) } : {}),
    };
    const required = goal.requiredMonthlyContribution;

    if (goal.overdue) {
      signals.push(signal('goal_overdue', goal.name, 'high', 'goals', base));
    } else if (input.focus === 'last_closed_month' && required !== undefined && toCents(required) > toCents(capacity)) {
      signals.push(signal('goal_behind', goal.name, 'medium', 'goals', {
        ...base,
        ...money({ requiredMonthly: required, capacity, shortfall: fromCents(toCents(required) - toCents(capacity)) }),
      }));
    } else if (goal.percentage >= GOAL_NEAR_MIN_PERCENT && goal.percentage < 100) {
      signals.push(signal('goal_near', goal.name, 'low', 'goals', base));
    }
  }

  return signals.sort(bySeverityThenSavings).slice(0, MAX_GOAL_SIGNALS);
}

function cardSignals(input: SignalInputs): InsightSignal[] {
  if (!input.creditCards) return [];

  const signals: InsightSignal[] = [];
  for (const card of input.creditCards) {
    if (card.creditLimit === null || card.usedLimit === null || card.creditLimit <= 0) continue;

    const limit = toCents(card.creditLimit);
    const used = toCents(card.usedLimit);
    const severity: InsightSeverity | null =
      used * 100 >= limit * CARD_LIMIT_HIGH_PERCENT ? 'high'
        : used * 100 >= limit * CARD_LIMIT_MEDIUM_PERCENT ? 'medium'
          : null;
    if (!severity) continue;

    signals.push(signal('card_limit_high', card.name, severity, 'accounts', {
      card: card.name,
      ...money({ usedLimit: card.usedLimit, creditLimit: card.creditLimit, available: fromCents(Math.max(0, limit - used)) }),
      ...percent({ percentUsed: (used / limit) * 100 }),
    }));
  }

  return signals;
}

function fixedCostSignals(input: SignalInputs): InsightSignal[] {
  if (input.income <= 0 || (input.recurringMonthlyExpenses === null && input.financingMonthlyPayments === null)) return [];

  const recurring = input.recurringMonthlyExpenses ?? 0;
  const financings = input.financingMonthlyPayments ?? 0;
  const fixedCents = toCents(recurring) + toCents(financings);
  const incomeCents = toCents(input.income);

  const severity: InsightSeverity | null =
    fixedCents * 100 > incomeCents * FIXED_COSTS_HIGH_PERCENT ? 'high'
      : fixedCents * 100 > incomeCents * FIXED_COSTS_MEDIUM_PERCENT ? 'medium'
        : null;
  if (!severity) return [];

  return [signal('fixed_costs_high', null, severity, 'transactions', {
    ...money({ fixedCosts: fromCents(fixedCents), recurring, financings, income: input.income }),
    ...percent({ percentOfIncome: (fixedCents / incomeCents) * 100 }),
  })];
}

function largeExpenseSignals(input: SignalInputs): InsightSignal[] {
  if (!input.largestExpenses || input.expenses <= 0) return [];

  const expensesCents = toCents(input.expenses);
  return input.largestExpenses
    .filter((expense) => toCents(expense.amount) * 100 >= expensesCents * LARGE_EXPENSE_MIN_SHARE_PERCENT
      && expense.amount >= LARGE_EXPENSE_MIN_AMOUNT)
    .sort((a, b) => b.amount - a.amount)
    .slice(0, MAX_LARGE_EXPENSES)
    .map((expense) => signal('large_expense', expense.description, 'low', 'transactions', {
      description: expense.description,
      ...money({ amount: expense.amount }),
      ...(expense.date ? { date: expense.date } : {}),
      ...percent({ percentOfExpenses: (toCents(expense.amount) / expensesCents) * 100 }),
    }));
}

function reserveSignals(input: SignalInputs): InsightSignal[] {
  const average = input.avgMonthlyExpenses;
  if (average === null || average <= 0 || input.totalBalance === null) return [];

  const averageCents = toCents(average);
  const balanceCents = toCents(input.totalBalance);

  // Dinheiro parado em conta ja e mais de 6 meses de gasto: a reserva nunca esta baixa junto.
  if (balanceCents > averageCents * IDLE_CASH_MONTHS) {
    return [signal('idle_cash', null, 'low', 'investments', {
      ...money({ totalBalance: input.totalBalance, average }),
      months: round1(balanceCents / averageCents),
    })];
  }

  if (input.investmentsValue === null) return [];

  const reserveCents = balanceCents + toCents(input.investmentsValue);
  if (reserveCents >= averageCents * EMERGENCY_RESERVE_MONTHS) return [];

  return [signal('emergency_reserve_low', null, reserveCents < averageCents * EMERGENCY_RESERVE_CRITICAL_MONTHS ? 'high' : 'medium', 'investments', {
    ...money({
      reserve: fromCents(reserveCents),
      average,
      targetReserve: fromCents(averageCents * EMERGENCY_RESERVE_MONTHS),
      missing: fromCents(averageCents * EMERGENCY_RESERVE_MONTHS - reserveCents),
    }),
    months: round1(reserveCents / averageCents),
  })];
}

function classificationSignals(input: SignalInputs): InsightSignal[] {
  const expensesCents = toCents(input.expenses);
  const unclassifiedCents = toCents(input.unclassifiedAmount);
  if (expensesCents <= 0 || unclassifiedCents * 100 < expensesCents * UNCLASSIFIED_MIN_SHARE_PERCENT) return [];

  return [signal('unclassified_high', null, 'low', 'analysis', {
    ...money({ amount: input.unclassifiedAmount }),
    ...percent({ percentOfExpenses: (unclassifiedCents / expensesCents) * 100 }),
  })];
}

function achievementSignals(input: SignalInputs): InsightSignal[] {
  if (input.focus !== 'last_closed_month' || input.savingsRatePercent === null || input.savingsRatePercent < GOOD_SAVINGS_RATE_PERCENT) return [];

  return [signal('good_savings_rate', null, 'low', 'analysis', {
    ...percent({ savingsRatePercent: input.savingsRatePercent }),
    ...money({ net: input.net, income: input.income }),
  })];
}

/** Garante ids unicos: o segundo "large_expense:Pix" vira "large_expense:Pix#2". */
function withUniqueIds(signals: InsightSignal[]): InsightSignal[] {
  const seen = new Map<string, number>();
  return signals.map((item) => {
    const count = (seen.get(item.id) ?? 0) + 1;
    seen.set(item.id, count);
    return count === 1 ? item : { ...item, id: `${item.id}#${count}` };
  });
}

/** Todos os sinais do mes, ordenados por severidade e depois pela maior economia; no maximo 15. */
/** "2026-10-01" -> "01/10/2026": o modelo copia a data como o usuario le, sem converter. */
export function formatDateBR(isoDay: string): string {
  const [year, month, day] = isoDay.slice(0, 10).split('-');
  return day && month && year ? `${day}/${month}/${year}` : isoDay;
}

export function buildInsightSignals(input: SignalInputs): InsightSignal[] {
  const signals = [
    ...budgetSignals(input),
    ...categorySignals(input),
    ...merchantSignals(input),
    ...subscriptionSignals(input),
    ...planGapSignals(input),
    ...cashflowSignals(input),
    ...goalSignals(input),
    ...cardSignals(input),
    ...fixedCostSignals(input),
    ...largeExpenseSignals(input),
    ...reserveSignals(input),
    ...classificationSignals(input),
    ...achievementSignals(input),
  ];

  return withUniqueIds(signals.sort(bySeverityThenSavings).slice(0, MAX_SIGNALS));
}
