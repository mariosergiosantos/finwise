import { z } from 'zod';

/**
 * Common Zod schemas shared across modules
 */

export const paginationSchema = z.object({
  page: z.string().optional().default('1').transform(Number).describe('Número da página'),
  limit: z.string().optional().default('10').transform(Number).describe('Quantidade de itens por página'),
});

export const idParamSchema = z.object({
  id: z.string().uuid().describe('ID único (UUID) do recurso'),
});

export const dateStringSchema = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato de data inválido (esperado YYYY-MM-DD)')
  .describe('Data no formato YYYY-MM-DD');

export const monthYearQuerySchema = z.object({
  month: z.string().optional().transform(v => v ? parseInt(v) : new Date().getMonth() + 1).describe('Mês da consulta (1-12)'),
  year: z.string().optional().transform(v => v ? parseInt(v) : new Date().getFullYear()).describe('Ano da consulta'),
});
