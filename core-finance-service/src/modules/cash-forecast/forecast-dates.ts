/** Datas da previsao: sempre so o dia, como AAAA-MM-DD (comparar textos ordena certo). */
const DAY_MS = 86_400_000;
/** Compromisso que venceu ha ate estes dias e ainda nao saiu: fim de semana, feriado ou banco que demora a enviar. */
const LATE_DAYS = 5;

export const dayKey = (date: Date): string => date.toISOString().slice(0, 10);

export function addDays(day: string, delta: number): string {
  return dayKey(new Date(Date.parse(`${day}T00:00:00.000Z`) + delta * DAY_MS));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / DAY_MS);
}

/** Soma meses a "AAAA-MM". */
export function addMonths(month: string, delta: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + delta, 1)).toISOString().slice(0, 7);
}

/** O dia `day` do mes; mes mais curto vale o ultimo dia (31 em fevereiro = 28 ou 29). */
export function dayInMonth(month: string, day: number): string {
  const [year, number] = month.split('-').map(Number);
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** Quando um vencimento pesa no saldo: no dia dele, ou hoje se atrasou pouco. Nulo = ja passou. */
export function effectiveDate(due: string, today: string): string | null {
  if (due >= today) return due;
  return daysBetween(due, today) <= LATE_DAYS ? today : null;
}

/** Distancia entre dias do mes, dando a volta: 31 e 1 sao vizinhos. */
export function dayDistance(a: number, b: number): number {
  const distance = Math.abs(a - b);
  return Math.min(distance, 30 - Math.min(distance, 30));
}

/** Meses de `from` a `to`, os dois incluidos ("AAAA-MM"). */
export function monthsFrom(from: string, to: string): string[] {
  const months: string[] = [];
  for (let month = from; month <= to; month = addMonths(month, 1)) months.push(month);
  return months;
}
