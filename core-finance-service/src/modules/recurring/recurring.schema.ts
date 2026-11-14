import { z } from 'zod';
import { isValidDateOnly } from '../../lib/recurrence';

export const MAX_INSTALLMENTS = 60;

export const createRecurringSchema = z.object({
  description: z.string().trim().min(1).max(120).describe('Descricao (ex.: Aluguel, Notebook)'),
  amount: z.number().positive().describe('Valor de cada ocorrencia (no parcelamento, o valor da parcela)'),
  type: z.enum(['income', 'expense']).describe('Tipo do lancamento'),
  categoryId: z.string().uuid().describe('UUID da categoria'),
  subCategoryId: z.string().uuid().nullable().optional().describe('UUID da subcategoria'),
  accountId: z.string().uuid().nullable().optional().describe('UUID da conta vinculada'),
  startDate: z
    .string()
    .refine(isValidDateOnly, 'Data invalida (use YYYY-MM-DD).')
    .describe('Data da primeira ocorrencia (YYYY-MM-DD); o dia dela e o dia do mes'),
  totalInstallments: z
    .number()
    .int()
    .min(2)
    .max(MAX_INSTALLMENTS)
    .nullable()
    .optional()
    .describe('Numero de parcelas; sem ele o lancamento e fixo, sem data para acabar'),
});

export const updateRecurringSchema = z.object({
  active: z.boolean().describe('Pausar (false) ou retomar (true) um lancamento fixo'),
});

export const recurringParamsSchema = z.object({ id: z.string().uuid() });
