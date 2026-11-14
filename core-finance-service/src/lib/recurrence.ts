/**
 * Aritmetica de datas dos lancamentos fixos e parcelados. Tudo em UTC e em "so o dia" (a data
 * chega como YYYY-MM-DD e e guardada como DATE), para a mesma conta dar o mesmo dia em qualquer
 * servidor.
 */

export function parseDateOnly(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function isValidDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(parseDateOnly(value).getTime())
    && parseDateOnly(value).toISOString().slice(0, 10) === value;
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

/**
 * Data da ocorrencia `index` (0 = a primeira, na propria `startDate`). Mensal, no mesmo dia do
 * mes; nos meses mais curtos vale o ultimo dia (31 -> 28/29/30), sem "vazar" para o mes seguinte
 * e sem deslocar as ocorrencias seguintes.
 */
export function occurrenceDate(startDate: Date, dayOfMonth: number, index: number): Date {
  const totalMonths = startDate.getUTCFullYear() * 12 + startDate.getUTCMonth() + index;
  const year = Math.floor(totalMonths / 12);
  const monthIndex = totalMonths % 12;
  const day = Math.min(dayOfMonth, daysInMonth(year, monthIndex));

  return new Date(Date.UTC(year, monthIndex, day));
}

/** O dia de hoje no fuso de Brasilia (onde as pessoas estao), como data UTC a meia-noite. */
export function todayInBrazil(now: Date = new Date()): Date {
  const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(now);
  return parseDateOnly(iso);
}

/**
 * Primeira ocorrencia que cai em `today` ou depois: usada ao retomar uma regra pausada, para nao
 * despejar de uma vez todos os meses em que ela ficou parada.
 */
export function firstOccurrenceOnOrAfter(startDate: Date, dayOfMonth: number, fromIndex: number, today: Date): number {
  let index = fromIndex;

  // O salto direto por meses evita laco longo; o ajuste fino fica por conta do while.
  const monthsBehind = (today.getUTCFullYear() * 12 + today.getUTCMonth())
    - (startDate.getUTCFullYear() * 12 + startDate.getUTCMonth()) - index;
  if (monthsBehind > 1) index += monthsBehind - 1;

  while (occurrenceDate(startDate, dayOfMonth, index).getTime() < today.getTime()) index += 1;

  return index;
}

/** Quantos meses de diferenca ha entre duas datas (pode ser negativo). */
export function monthsBetween(from: Date, to: Date): number {
  return (to.getUTCFullYear() * 12 + to.getUTCMonth()) - (from.getUTCFullYear() * 12 + from.getUTCMonth());
}
