import { z } from 'zod';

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

export const monthYearQuerySchema = z.object({
  month: z.coerce.number().optional().default(() => new Date().getMonth() + 1).describe('Mes da consulta (1-12)'),
  year: z.coerce.number().optional().default(() => new Date().getFullYear()).describe('Ano da consulta'),
});
