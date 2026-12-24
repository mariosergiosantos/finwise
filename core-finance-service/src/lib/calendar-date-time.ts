/**
 * Data e hora de um lancamento: o relogio de parede do Brasil (UTC-3) guardado nos componentes UTC
 * do `timestamp` (mesma convencao das datas de calendario: 30/04/2026 21:26 -> 2026-04-30T21:26:00Z).
 * O dia nunca muda por fuso e a hora exibida e a do banco, nao a da maquina.
 */
const BRAZIL_OFFSET_MS = 3 * 60 * 60 * 1000;

const CALENDAR_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d{1,9})?(Z|[+-]\d{2}:?\d{2})?)?$/;

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function isRealDay(year: number, month: number, day: number): boolean {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/**
 * `YYYY-MM-DD` (so dia) ou `YYYY-MM-DD[T ]HH:mm[:ss]` para `YYYY-MM-DDTHH:mm:ss` (relogio de
 * Brasilia, sem fuso). Com `Z` ou offset o texto e um instante e e convertido para Brasilia.
 * `null` quando a data ou a hora nao existe.
 */
export function normalizeCalendarDateTime(value: string): string | null {
  const match = CALENDAR_DATE_TIME.exec(value.trim());
  if (!match) return null;
  const [, yearRaw, monthRaw, dayRaw, hourRaw, minuteRaw, secondRaw, zone] = match;
  const [year, month, day] = [Number(yearRaw), Number(monthRaw), Number(dayRaw)];
  if (!isRealDay(year, month, day)) return null;
  if (hourRaw === undefined) return `${yearRaw}-${monthRaw}-${dayRaw}`;

  const [hour, minute, second] = [Number(hourRaw), Number(minuteRaw), Number(secondRaw ?? '00')];
  if (hour > 23 || minute > 59 || second > 59) return null;

  if (zone) {
    const offset = zone === 'Z' ? 'Z' : zone.replace(/^([+-]\d{2})(\d{2})$/, '$1:$2');
    const instant = new Date(`${yearRaw}-${monthRaw}-${dayRaw}T${hourRaw}:${minuteRaw}:${pad(second)}${offset}`);
    if (Number.isNaN(instant.getTime())) return null;
    const local = new Date(instant.getTime() - BRAZIL_OFFSET_MS);
    return `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}`;
  }

  return `${yearRaw}-${monthRaw}-${dayRaw}T${hourRaw}:${minuteRaw}:${pad(second)}`;
}

/** `true` para o que `normalizeCalendarDateTime` aceita. */
export function isCalendarDateTime(value: string): boolean {
  return normalizeCalendarDateTime(value) !== null;
}

/**
 * `Date` para gravar no Postgres: os componentes UTC sao o dia e a hora de Brasilia (com ou sem
 * hora no texto; sem hora, meia-noite). Aceita tambem o texto cru com fuso.
 */
export function calendarDateTimeToDate(value: string): Date {
  const canonical = normalizeCalendarDateTime(value) ?? value.trim();
  const [dayPart, timePart] = canonical.split(/[T ]/);
  const [year, month, day] = dayPart.split('-').map(Number);
  if (!timePart) return new Date(Date.UTC(year, month - 1, day));
  const [hour, minute, second] = timePart.split(':').map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second || 0));
}

/**
 * Num `update`, o hub manda so o dia quando a pessoa mexe no campo de data: a hora que ja estava
 * gravada continua (meia-noite = sem hora). Texto com hora vale como veio.
 */
export function mergeCalendarDateTime(value: string, existing?: Date): Date {
  const canonical = normalizeCalendarDateTime(value);
  if (canonical === null) return existing instanceof Date ? existing : calendarDateTimeToDate(value);
  if (canonical.includes('T')) return calendarDateTimeToDate(canonical);
  // Registro sem data (mocks antigos) ou zerado: fica so o dia informado.
  if (!(existing instanceof Date) || Number.isNaN(existing.getTime())) return calendarDateTimeToDate(canonical);
  const time = existing.toISOString().slice(11, 19);
  return calendarDateTimeToDate(time === '00:00:00' ? canonical : `${canonical}T${time}`);
}
