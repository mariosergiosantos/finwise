/** Um mês do calendário (month: 1 a 12). */
export interface MonthPeriod {
  month: number;
  year: number;
}

export function currentPeriod(now: Date = new Date()): MonthPeriod {
  return { month: now.getMonth() + 1, year: now.getFullYear() };
}

export function previousPeriod({ month, year }: MonthPeriod): MonthPeriod {
  return month === 1 ? { month: 12, year: year - 1 } : { month: month - 1, year };
}

export function nextPeriod({ month, year }: MonthPeriod): MonthPeriod {
  return month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
}

export function isSamePeriod(a: MonthPeriod, b: MonthPeriod): boolean {
  return a.month === b.month && a.year === b.year;
}

/** O período escolhido é o atual, ou está no futuro (a navegação não passa do mês atual). */
export function isCurrentOrFuture(period: MonthPeriod, now: Date = new Date()): boolean {
  const current = currentPeriod(now);
  return period.year * 12 + period.month >= current.year * 12 + current.month;
}

/** O período é o primeiro (ou anterior ao primeiro) que o seletor oferece: janeiro do primeiro ano do produto. */
export function isEarliestPeriod({ month, year }: MonthPeriod): boolean {
  return year * 12 + month <= FIRST_SELECTABLE_YEAR * 12 + 1;
}

/** Muda o ano mantendo o mês. */
export function shiftYear({ month, year }: MonthPeriod, delta: number): MonthPeriod {
  return { month, year: year + delta };
}

/** O primeiro período é estritamente anterior ao segundo. */
export function isBeforePeriod(a: MonthPeriod, b: MonthPeriod): boolean {
  return a.year * 12 + a.month < b.year * 12 + b.month;
}

/** "novembro" */
export function monthName(month: number): string {
  return new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" }).format(new Date(Date.UTC(2026, month - 1, 1)));
}

/** "Novembro de 2026" */
export function periodLabel({ month, year }: MonthPeriod): string {
  const name = monthName(month);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`;
}

/** "Jan/2026" */
export function shortPeriodLabel({ month, year }: MonthPeriod): string {
  const name = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(2026, month - 1, 1)))
    .replace(".", "");
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}/${year}`;
}

/** "Jan/2026 – Mar/2026" */
export function periodRangeLabel(start: MonthPeriod, end: MonthPeriod): string {
  return `${shortPeriodLabel(start)} – ${shortPeriodLabel(end)}`;
}

/**
 * Frase curta comparando o valor com o do mês anterior ("+12% em relação a outubro"). Sem base
 * de comparação (mês anterior zerado) não inventa percentual: diz que não há dados.
 */
export function compareWithPrevious(current: number, previous: number, previousMonth: number): string {
  const name = monthName(previousMonth);
  if (previous === 0) return current === 0 ? `Sem movimento em ${name}` : `Sem dados em ${name} para comparar`;

  const change = ((current - previous) / Math.abs(previous)) * 100;
  const rounded = Math.round(Math.abs(change));
  if (rounded === 0) return `Igual a ${name}`;

  return `${change > 0 ? "+" : "−"}${rounded}% em relação a ${name}`;
}

/** Primeiro ano oferecido nos seletores: o app não tem dados anteriores ao lançamento. */
export const FIRST_SELECTABLE_YEAR = 2024;

/**
 * Quantos meses à frente a tela de Transações deixa olhar: as parcelas do cartão que o banco já
 * informa (a Pluggy manda até o fim do parcelamento, que passa de um ano em compras longas).
 */
export const MAX_FUTURE_MONTHS = 24;

/** O último mês que a tela de Transações oferece: o atual mais `MAX_FUTURE_MONTHS`. */
export function lastSelectablePeriod(now: Date = new Date()): MonthPeriod {
  const total = now.getFullYear() * 12 + now.getMonth() + MAX_FUTURE_MONTHS;
  return { month: (total % 12) + 1, year: Math.floor(total / 12) };
}

/**
 * Anos do seletor: do primeiro ano do produto até o atual (ou até `last`, quando a tela deixa olhar o
 * futuro), do mais recente para o mais antigo. Antes a lista era fixa em 2024–2026, e em janeiro de
 * 2027 ninguém conseguiria escolher o ano corrente.
 */
export function yearOptions(now: Date = new Date(), last?: MonthPeriod): number[] {
  const current = now.getFullYear();
  const top = Math.max(current, last?.year ?? current);
  const first = Math.min(FIRST_SELECTABLE_YEAR, current);
  return Array.from({ length: top - first + 1 }, (_, index) => top - index);
}
