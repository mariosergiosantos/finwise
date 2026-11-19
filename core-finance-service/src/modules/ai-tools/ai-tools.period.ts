export const PERIODS = [
  'current_month',
  'last_month',
  'last_3_months',
  'last_6_months',
  'year_to_date',
  'last_12_months',
  'custom',
] as const;

export type PeriodName = (typeof PERIODS)[number];

export interface PeriodInput {
  period?: PeriodName;
  from?: string;
  to?: string;
}

export interface ResolvedPeriod {
  /** Inicio (inclusive) e fim (inclusive, 23:59:59.999 UTC) do periodo. */
  from: Date;
  to: Date;
  /** Datas YYYY-MM-DD, para devolver ao modelo e ao usuario. */
  fromDate: string;
  toDate: string;
  /** Periodo composto por meses fechados (do dia 1 ao ultimo dia). */
  monthAligned: boolean;
  months: number;
}

/** Teto de intervalo: protege a consulta e o tamanho da resposta. */
export const MAX_PERIOD_MONTHS = 24;

const DAY_MS = 24 * 60 * 60 * 1000;

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400 });
}

const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
const startOfMonth = (year: number, month0: number): Date => new Date(Date.UTC(year, month0, 1));
const endOfMonth = (year: number, month0: number): Date => new Date(Date.UTC(year, month0 + 1, 0, 23, 59, 59, 999));

function parseDay(value: string, field: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = match ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))) : null;

  if (!date || Number.isNaN(date.getTime()) || isoDate(date) !== value) {
    throw badRequest(`Data inválida em "${field}": use o formato YYYY-MM-DD.`);
  }

  return date;
}

function describe(from: Date, to: Date): ResolvedPeriod {
  const monthAligned = from.getUTCDate() === 1 && new Date(to.getTime() + 1).getUTCDate() === 1;
  const months = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth()) + 1;

  return { from, to, fromDate: isoDate(from), toDate: isoDate(to), monthAligned, months };
}

/**
 * Resolve o periodo pedido pela ferramenta. Periodos nomeados sao de meses fechados e incluem o
 * mes corrente: `last_3_months` = o mes atual e os dois anteriores. O intervalo devolvido vai na
 * resposta para a IA dizer ao usuario exatamente o que foi considerado.
 */
export function resolvePeriod(input: PeriodInput, now: Date = new Date()): ResolvedPeriod {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const hasDates = input.from !== undefined || input.to !== undefined;

  // O modelo costuma mandar so as datas, sem "custom". Ignora-las devolvia o mes atual com o
  // rotulo do periodo pedido ("julho a outubro" virava novembro), entao datas sem periodo
  // sao um intervalo exato, e datas junto de um periodo nomeado sao recusadas.
  if (hasDates && input.period !== undefined && input.period !== 'custom') {
    throw badRequest('As datas "from"/"to" só valem com o período "custom". Para um intervalo exato use "custom" com from e to; para um período nomeado, não envie datas.');
  }

  const period = input.period ?? (hasDates ? 'custom' : 'current_month');

  switch (period) {
    case 'current_month':
      return describe(startOfMonth(year, month), endOfMonth(year, month));
    case 'last_month':
      return describe(startOfMonth(year, month - 1), endOfMonth(year, month - 1));
    case 'last_3_months':
      return describe(startOfMonth(year, month - 2), endOfMonth(year, month));
    case 'last_6_months':
      return describe(startOfMonth(year, month - 5), endOfMonth(year, month));
    case 'last_12_months':
      return describe(startOfMonth(year, month - 11), endOfMonth(year, month));
    case 'year_to_date':
      return describe(startOfMonth(year, 0), endOfMonth(year, month));
    case 'custom': {
      if (!input.from || !input.to) {
        throw badRequest('Período "custom" exige "from" e "to".');
      }

      const from = parseDay(input.from, 'from');
      const toDay = parseDay(input.to, 'to');

      if (toDay < from) {
        throw badRequest('"to" deve ser igual ou posterior a "from".');
      }

      const to = new Date(toDay.getTime() + DAY_MS - 1);
      const resolved = describe(from, to);

      if ((to.getTime() - from.getTime()) / DAY_MS > MAX_PERIOD_MONTHS * 31) {
        throw badRequest(`O período não pode passar de ${MAX_PERIOD_MONTHS} meses.`);
      }

      return resolved;
    }
  }
}

/** O periodo imediatamente anterior, com a mesma duracao (em meses fechados quando possivel). */
export function previousPeriod(period: ResolvedPeriod): ResolvedPeriod {
  const to = new Date(period.from.getTime() - 1);

  if (period.monthAligned) {
    const from = startOfMonth(period.from.getUTCFullYear(), period.from.getUTCMonth() - period.months);
    return describe(from, to);
  }

  const span = period.to.getTime() - period.from.getTime() + 1;
  return describe(new Date(to.getTime() - span + 1), to);
}
