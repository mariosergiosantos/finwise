import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';
import { paginationSchema } from '../../lib/schemas';

const investmentTypeSchema = z.enum([
  'fixed_income',
  'variable_income',
  'private_pension',
  'funds',
  'savings',
  'crypto',
  'others',
]);

const investmentStatusSchema = z.enum(['active', 'redeemed', 'matured']);
const rateTypeSchema = z.enum(['prefixado', 'posfixado', 'hibrido']);

export const listInvestmentsSchema = paginationSchema.extend({
  type: investmentTypeSchema.optional(),
  status: investmentStatusSchema.optional(),
  scope: scopeParamSchema,
});

export const investmentSchema = z.object({
  name: z.string().min(1).describe('Nome do investimento'),
  type: investmentTypeSchema.default('fixed_income'),
  institution: z.string().min(1).optional().nullable(),
  amount: z.number().positive(),
  current_value: z.number().nonnegative().optional().nullable(),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  rate: z.number().nonnegative().optional().nullable(),
  rate_type: rateTypeSchema.optional().nullable(),
  status: investmentStatusSchema.default('active'),
  description: z.string().optional().nullable(),
  shared_with_family: z.boolean().optional(),
});

export const updateInvestmentSchema = investmentSchema.partial();
