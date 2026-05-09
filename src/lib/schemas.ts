import { z } from 'zod';

/**
 * Common Zod schemas shared across modules
 */

export const paginationSchema = z.object({
  page: z.coerce.number().optional().default(1).describe('Número da página'),
  limit: z.coerce.number().optional().default(20).describe('Quantidade de itens por página'),
});

export const idParamSchema = z.object({
  id: z.string().uuid().describe('ID único (UUID) do recurso'),
});

export const dateStringSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (esperado YYYY-MM-DD)')
  .describe('Data no formato YYYY-MM-DD');

export const monthYearQuerySchema = z.object({
  month: z.coerce.number().optional().default(() => new Date().getMonth() + 1).describe('Mês da consulta (1-12)'),
  year: z.coerce.number().optional().default(() => new Date().getFullYear()).describe('Ano da consulta'),
});
