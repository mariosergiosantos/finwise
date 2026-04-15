import { z } from 'zod';
import { paginationSchema, idParamSchema } from '../../lib/schemas';

export const listFinancingsSchema = paginationSchema.extend({
  type: z.string().optional().describe('Filtrar por tipo de financiamento (ex: personal, real_estate, vehicle)'),
  status: z.enum(['active', 'paid_off', 'cancelled']).optional().describe('Filtrar por status do financiamento'),
});

export const financingSchema = z.object({
  name: z.string().min(1).describe('Nome do financiamento'),
  type: z.string().default('personal').describe('Tipo do financiamento (ex: personal, real_estate, vehicle)'),
  institution: z.string().min(1).describe('Instituição financeira'),
  total_amount: z.number().positive().describe('Valor total financiado'),
  outstanding_amount: z.number().nonnegative().optional().describe('Saldo devedor atual'),
  monthly_payment: z.number().positive().describe('Valor da parcela mensal'),
  interest_rate: z.number().nonnegative().describe('Taxa de juros anual (%)'),
  installments_total: z.number().int().positive().describe('Total de parcelas'),
  installments_paid: z.number().int().nonnegative().default(0).describe('Quantidade de parcelas já pagas'),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Data de início (YYYY-MM-DD)'),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().describe('Previsão de término (YYYY-MM-DD)'),
  status: z.enum(['active', 'paid_off', 'cancelled']).default('active').describe('Status atual do financiamento'),
  description: z.string().optional().nullable().describe('Observações adicionais'),
});

export const updateFinancingSchema = financingSchema.partial();
