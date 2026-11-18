import type { IncomePlan } from '../income-plan/income-plan.service';
import type { FutureContributions } from './future-contributions';

export type BucketKey = 'essential' | 'lifestyle' | 'future';

type RuleType = 'ESSENTIAL' | 'LIFESTYLE' | 'FINANCIAL_GOALS' | string | null | undefined;

interface ClassifiableExpense {
  amount: unknown;
  category?: { ruleType?: RuleType } | null;
  subCategory?: { ruleType?: RuleType } | null;
}

export interface IncomeBucket {
  key: BucketKey;
  amount: number;
  /** Fatia da renda do periodo, em % com uma casa decimal. */
  percent: number;
  targetPct: number;
  /** Quanto da renda o plano reserva para a fatia. */
  targetAmount: number;
  /** Essencial e Estilo de vida sao tetos (`over` passa do alvo); Futuro e piso (`under` fica abaixo). */
  status: 'ok' | 'over' | 'under';
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const round1 = (value: number) => Math.round(value * 10) / 10;

/**
 * Fatia do plano de uma despesa. A subcategoria, mais especifica, vale antes da categoria
 * ("Uber/99" e Estilo de vida dentro de "Transporte", que e Essencial). Sem tipo devolve null:
 * a despesa fica "sem tipo" em vez de cair calada em Estilo de vida.
 */
export function bucketOf(expense: ClassifiableExpense): BucketKey | null {
  const ruleType = expense.subCategory?.ruleType ?? expense.category?.ruleType ?? null;
  if (ruleType === 'ESSENTIAL') return 'essential';
  if (ruleType === 'LIFESTYLE') return 'lifestyle';
  if (ruleType === 'FINANCIAL_GOALS') return 'future';
  return null;
}

export function percentOf(amount: number, income: number): number {
  return income > 0 ? round1((amount / income) * 100) : 0;
}

/** Monta as tres fatias contra o plano do usuario. O dinheiro guardado entra em Futuro. */
export function buildIncomeBuckets(
  totalIncome: number,
  expenseByBucket: Record<BucketKey, number>,
  contributions: FutureContributions,
  plan: IncomePlan,
): IncomeBucket[] {
  const amounts: Record<BucketKey, number> = {
    essential: expenseByBucket.essential,
    lifestyle: expenseByBucket.lifestyle,
    future: expenseByBucket.future + contributions.goalContributions + contributions.investmentTransfers,
  };
  const targets: Record<BucketKey, number> = {
    essential: plan.essentialPct,
    lifestyle: plan.lifestylePct,
    future: plan.futurePct,
  };

  return (['essential', 'lifestyle', 'future'] as const).map((key) => {
    const amount = round2(amounts[key]);
    const targetAmount = round2((totalIncome * targets[key]) / 100);
    const status = key === 'future'
      ? (amount >= targetAmount ? 'ok' : 'under')
      : (amount <= targetAmount ? 'ok' : 'over');

    return { key, amount, percent: percentOf(amount, totalIncome), targetPct: targets[key], targetAmount, status };
  });
}
