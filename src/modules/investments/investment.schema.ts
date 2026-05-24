import { z } from 'zod';
import { paginationSchema, idParamSchema } from '../../lib/schemas';

export const listInvestmentsSchema = paginationSchema.extend({
  type: z.string().optional().describe('Filtrar por tipo de investimento (ex: fixed_income, variable_income)'),
  status: z.enum(['active', 'closed', 'cancelled']).optional().describe('Filtrar por status do investimento'),
});

export const investmentSchema = z.object({
  name: z.string().min(1).describe('Nome do investimento'),
  type: z.string().default('fixed_income').describe('Tipo do investimento (ex: fixed_income, variable_income, crypto, etc)'),
  institution: z.string().min(1).describe('Instituição financeira'),
  amount: z.number().positive().describe('Valor inicial investido'),
  current_value: z.number().nonnegative().optional().describe('Valor atualizado do investimento'),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Data de início (YYYY-MM-DD)'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().describe('Data de vencimento (YYYY-MM-DD)'),
  rate: z.number().nonnegative().optional().nullable().describe('Taxa de rentabilidade'),
  rate_type: z.string().optional().nullable().describe('Tipo da taxa (ex: CDI, IPCA, pré)'),
  status: z.enum(['active', 'closed', 'cancelled']).default('active').describe('Status atual do investimento'),
  description: z.string().optional().nullable().describe('Observações adicionais'),
});

export const updateInvestmentSchema = investmentSchema.partial();
