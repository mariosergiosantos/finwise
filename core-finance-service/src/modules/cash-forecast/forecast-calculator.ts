import { addDays } from './forecast-dates';

export type ForecastOrigin = 'scheduled' | 'recurring' | 'card_bill' | 'installments' | 'detected' | 'financing';

export interface ForecastItem {
  /** Estavel entre consultas: ignorar vale para todas as datas da mesma origem (na fatura, so para a do mes). */
  key: string;
  date: string;
  description: string;
  type: 'income' | 'expense';
  cents: number;
  origin: ForecastOrigin;
  /** O valor ainda vai mudar (fatura aberta). */
  partial?: boolean;
  ignored: boolean;
}

export interface DailyBalance {
  date: string;
  certainCents: number;
  /** Nulo sem historico suficiente para um gasto medio. */
  realisticCents: number | null;
}

/** Gasto medio previsto: na conta sai todo dia; no cartao se acumula e sai no vencimento da fatura. */
export interface AverageSpending {
  accountCentsPerDay: number;
  cards: Array<{ centsPerDay: number; dueDateOf: (day: string) => string }>;
}

/** Saldo no fim de cada dia, de hoje a hoje + `days`. O gasto medio comeca amanha: o de hoje ja esta no extrato. */
export function buildDailyBalances(input: {
  startCents: number;
  items: ForecastItem[];
  average: AverageSpending | null;
  today: string;
  days: number;
}): DailyBalance[] {
  const { startCents, items, average, today, days } = input;
  const end = addDays(today, days);

  const moveByDay = new Map<string, number>();
  for (const item of items) {
    if (item.ignored) continue;
    moveByDay.set(item.date, (moveByDay.get(item.date) ?? 0) + (item.type === 'income' ? item.cents : -item.cents));
  }

  const cardSpendByDay = new Map<string, number>();
  for (const card of average?.cards ?? []) {
    for (let day = addDays(today, 1); day <= end; day = addDays(day, 1)) {
      const due = card.dueDateOf(day);
      cardSpendByDay.set(due, (cardSpendByDay.get(due) ?? 0) + card.centsPerDay);
    }
  }

  const balances: DailyBalance[] = [];
  let certain = startCents;
  let spent = 0;
  for (let offset = 0; offset <= days; offset += 1) {
    const date = addDays(today, offset);
    certain += moveByDay.get(date) ?? 0;
    if (average && offset > 0) spent += average.accountCentsPerDay + (cardSpendByDay.get(date) ?? 0);
    balances.push({ date, certainCents: certain, realisticCents: average ? Math.round(certain - spent) : null });
  }
  return balances;
}

/** Primeiro dia em que o saldo fica negativo, ou nulo. */
export function firstNegativeDate(balances: DailyBalance[], line: 'certainCents' | 'realisticCents'): string | null {
  return balances.find((day) => (day[line] ?? 0) < 0)?.date ?? null;
}
