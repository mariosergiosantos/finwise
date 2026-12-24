import { z } from 'zod';
import { normalizeCalendarDateTime } from './calendar-date-time';
import { todayInBrazil } from './recurrence';

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1).describe('Numero da pagina'),
  limit: z.coerce.number().int().min(1).max(100).default(20).describe('Quantidade de itens por pagina'),
});

export const idParamSchema = z.object({
  id: z.string().uuid().describe('ID unico (UUID) do recurso'),
});

export const dateStringSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data invalido (esperado YYYY-MM-DD)')
  .describe('Data no formato YYYY-MM-DD');

/** `YYYY-MM-DD` que existe no calendario: `new Date('2026-02-31')` viraria 03/03 em silencio. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const calendarDateSchema = z.string()
  .refine(isCalendarDate, { message: 'Data inválida (use AAAA-MM-DD).' })
  .describe('Data no formato YYYY-MM-DD');

/**
 * Data com hora opcional. O texto sai normalizado no relogio de Brasilia sem fuso
 * (`YYYY-MM-DD` ou `YYYY-MM-DDTHH:mm:ss`), que e o que `calendarDateTimeToDate` grava.
 */
export const calendarDateTimeSchema = z.string()
  .transform((value, ctx) => {
    const canonical = normalizeCalendarDateTime(value);
    if (canonical === null) {
      ctx.addIssue({ code: 'custom', message: 'Data inválida (use AAAA-MM-DD ou AAAA-MM-DDTHH:mm).' });
      return z.NEVER;
    }
    return canonical;
  })
  .describe('Data no formato YYYY-MM-DD ou YYYY-MM-DDTHH:mm (hora de Brasilia)');

/** Teto das colunas de dinheiro Decimal(12,2): acima disso o banco recusa (e a API devolvia 500). */
export const MAX_MONEY_AMOUNT = 9999999999.99;

/** Valor de lancamento: sempre positivo (o sinal vem do `type`) e dentro do teto da coluna. */
export const moneyAmountSchema = z.number()
  .positive('O valor precisa ser maior que zero.')
  .max(MAX_MONEY_AMOUNT, 'Valor acima do limite permitido.');

export const monthYearQuerySchema = z.object({
  // Mes corrente pelo relogio do Brasil (o container roda em UTC e viraria o mes 3h antes).
  month: z.coerce.number().optional().default(() => todayInBrazil().getUTCMonth() + 1).describe('Mes da consulta (1-12)'),
  year: z.coerce.number().optional().default(() => todayInBrazil().getUTCFullYear()).describe('Ano da consulta'),
});
