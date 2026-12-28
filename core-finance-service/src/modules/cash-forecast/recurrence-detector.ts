import { merchantKey } from '../../lib/merchant-key';
import { addDays, addMonths, dayInMonth, daysBetween, effectiveDate, monthsFrom } from './forecast-dates';

/** Vezes seguidas para valer como recorrencia. */
const MIN_OCCURRENCES = 3;
/** Quanto cada valor pode se afastar dos mais recentes. */
const AMOUNT_TOLERANCE = 0.2;
/** Intervalo entre duas vezes: um mes, com folga para fim de semana e feriado. Medir por mes civil quebraria o dia 31. */
const MIN_GAP_DAYS = 25;
const MAX_GAP_DAYS = 37;
/** Mais lancamentos por mes que isto e compra frequente (mercado, transporte), nao compromisso. */
const MAX_PER_MONTH = 2;
/** Vencimento a menos disto do ultimo lancamento e o mesmo que ja caiu. */
const SAME_OCCURRENCE_DAYS = 15;

const MONTH_NAMES = /\b(jan(eiro)?|fev(ereiro)?|mar(co)?|abr(il)?|maio?|jun(ho)?|jul(ho)?|ago(sto)?|set(embro)?|out(ubro)?|nov(embro)?|dez(embro)?)\b/g;
const INSTALLMENT = /\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/i;

export interface HistoryRow {
  id: string;
  accountId: string;
  type: 'income' | 'expense';
  description: string;
  cents: number;
  /** AAAA-MM-DD */
  date: string;
}

export interface DetectedRecurrence {
  key: string;
  accountId: string;
  type: 'income' | 'expense';
  /** Descricao do lancamento mais recente. */
  description: string;
  cents: number;
  dayOfMonth: number;
  lastDate: string;
  /** Quantas ainda faltam, quando o texto conta parcelas ("11/12"); nulo = sem fim. */
  remaining: number | null;
  /** Lancamentos que formam a serie (saem do gasto medio). */
  rowIds: string[];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

/** Mes e numero soltos mudam toda vez ("Salario 12/2026", "Mensalidade out/26") e separariam a serie. */
function seriesName(description: string): string {
  return merchantKey(description).replace(/\b\d+\b/g, ' ').replace(MONTH_NAMES, ' ').replace(/\s+/g, ' ').trim();
}

/** Do lancamento `rows[0]` para tras, um por mes, parando no primeiro valor fora da faixa. `rows` do mais novo ao mais velho. */
function walkBack(rows: HistoryRow[], tolerance: number): HistoryRow[] {
  const series = [rows[0]];
  for (;;) {
    const last = series[series.length - 1];
    const typical = median(series.slice(0, MIN_OCCURRENCES).map((row) => row.cents));
    const previous = rows
      .filter((row) => {
        const gap = daysBetween(row.date, last.date);
        return gap >= MIN_GAP_DAYS && gap <= MAX_GAP_DAYS && Math.abs(row.cents - typical) <= typical * tolerance;
      })
      .sort((a, b) => Math.abs(daysBetween(a.date, last.date) - 30) - Math.abs(daysBetween(b.date, last.date) - 30))[0];
    if (!previous) return series;
    series.push(previous);
  }
}

/** "11/12" seguido de "10/12": falta uma. O numero que nao anda de um em um e data ou outra coisa. */
function remainingInstallments([latest, previous]: HistoryRow[]): number | null {
  const [, number, total] = INSTALLMENT.exec(latest.description) ?? [];
  const [, previousNumber, previousTotal] = INSTALLMENT.exec(previous.description) ?? [];
  if (!total || total !== previousTotal || Number(number) !== Number(previousNumber) + 1) return null;
  return Math.max(0, Number(total) - Number(number));
}

/**
 * Acha o que cai todo mes nas contas (salario, aluguel, escola), para prever sem cadastro: em conta conectada a
 * pessoa nao pode criar lancamento fixo. Uma serie e a mesma conta, tipo e estabelecimento, a cada mes, com valor
 * parecido, e ainda viva (caiu ha pouco mais de um mes, no maximo). O mesmo texto pode ter duas (adiantamento e
 * saldo do salario), e um lancamento avulso no meio (13o) nao derruba a serie.
 */
export function detectRecurrences(
  rows: HistoryRow[],
  today: string,
  { amountTolerance = AMOUNT_TOLERANCE }: { amountTolerance?: number } = {},
): DetectedRecurrence[] {
  const groups = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const name = seriesName(row.description);
    if (!name || row.cents <= 0) continue;
    const key = `detected:${row.accountId}:${row.type}:${name}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }

  const oldestLast = addDays(today, -MAX_GAP_DAYS);
  const detected: DetectedRecurrence[] = [];
  for (const [key, group] of groups) {
    let pending = [...group].sort((a, b) => b.date.localeCompare(a.date));
    const found: HistoryRow[][] = [];
    while (pending.length >= MIN_OCCURRENCES && pending[0].date >= oldestLast) {
      const series = walkBack(pending, amountTolerance);
      const start = series[series.length - 1].date;
      const frequent = group.filter((row) => row.date >= start).length > series.length * MAX_PER_MONTH + 1;
      const isSeries = series.length >= MIN_OCCURRENCES && !frequent;
      if (isSeries) found.push(series);
      const used = new Set(isSeries ? series : [pending[0]]);
      pending = pending.filter((row) => !used.has(row));
    }

    const recurrences = found
      .map((series) => ({
        accountId: series[0].accountId,
        type: series[0].type,
        description: series[0].description,
        cents: median(series.slice(0, MIN_OCCURRENCES).map((row) => row.cents)),
        dayOfMonth: median(series.map((row) => Number(row.date.slice(8)))),
        lastDate: series[0].date,
        remaining: remainingInstallments(series),
        rowIds: series.map((row) => row.id),
      }))
      .sort((a, b) => a.dayOfMonth - b.dayOfMonth);
    // Pela ordem do dia, para a chave (e o que a pessoa ignorou) nao trocar de serie no mes que vem.
    detected.push(...recurrences.map((recurrence, index) => ({ key: recurrences.length > 1 ? `${key}:${index + 1}` : key, ...recurrence })));
  }
  return detected;
}

/** Proximas datas da serie, de hoje a `end`. A vez que ja caiu nao repete. */
export function upcomingDates(
  recurrence: Pick<DetectedRecurrence, 'dayOfMonth' | 'lastDate' | 'remaining'>,
  today: string,
  end: string,
): string[] {
  return monthsFrom(addMonths(today.slice(0, 7), -1), end.slice(0, 7))
    .map((month) => dayInMonth(month, recurrence.dayOfMonth))
    .filter((due) => daysBetween(recurrence.lastDate, due) > SAME_OCCURRENCE_DAYS)
    .map((due) => effectiveDate(due, today))
    .filter((date): date is string => date !== null && date <= end)
    .slice(0, recurrence.remaining ?? undefined);
}
