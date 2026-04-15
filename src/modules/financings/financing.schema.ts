import { z } from 'zod';
import { paginationSchema, idParamSchema } from '../../lib/schemas';

export const listFinancingsSchema = paginationSchema.extend({
  type: z.string().optional(),
  status: z.enum(['active', 'paid_off', 'cancelled']).optional(),
});

export const financingSchema = z.object({
  name: z.string().min(1),
  type: z.string().default('personal'),
  institution: z.string().min(1),
  total_amount: z.number().positive(),
  outstanding_amount: z.number().nonnegative().optional(),
  monthly_payment: z.number().positive(),
  interest_rate: z.number().nonnegative(),
  installments_total: z.number().int().positive(),
  installments_paid: z.number().int().nonnegative().default(0),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  status: z.enum(['active', 'paid_off', 'cancelled']).default('active'),
  description: z.string().optional().nullable(),
});

export const updateFinancingSchema = financingSchema.partial();
