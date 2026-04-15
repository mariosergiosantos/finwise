import { z } from 'zod';
import { paginationSchema, idParamSchema } from '../../lib/schemas';

export const listInvestmentsSchema = paginationSchema.extend({
  type: z.string().optional(),
  status: z.enum(['active', 'closed', 'cancelled']).optional(),
});

export const investmentSchema = z.object({
  name: z.string().min(1),
  type: z.string().default('fixed_income'),
  institution: z.string().min(1),
  amount: z.number().positive(),
  current_value: z.number().nonnegative().optional(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  rate: z.number().nonnegative().optional().nullable(),
  rate_type: z.string().optional().nullable(),
  status: z.enum(['active', 'closed', 'cancelled']).default('active'),
  description: z.string().optional().nullable(),
});

export const updateInvestmentSchema = investmentSchema.partial();
