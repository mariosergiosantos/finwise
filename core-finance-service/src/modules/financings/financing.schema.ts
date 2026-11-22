import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';
import { paginationSchema } from '../../lib/schemas';

const financingTypeSchema = z.enum([
  'real_estate',
  'vehicle',
  'personal',
  'education',
  'other',
]);

const financingStatusSchema = z.enum(['active', 'paid_off', 'cancelled']);

export const listFinancingsSchema = paginationSchema.extend({
  type: financingTypeSchema.optional(),
  status: financingStatusSchema.optional(),
  scope: scopeParamSchema,
});

export const financingSchema = z.object({
  name: z.string().min(1),
  type: financingTypeSchema,
  institution: z.string().min(1).optional().nullable(),
  institution_id: z.string().uuid().optional().nullable(),
  total_amount: z.number().positive(),
  outstanding_amount: z.number().nonnegative().optional().nullable(),
  monthly_payment: z.number().positive(),
  interest_rate: z.number().nonnegative().optional().nullable(),
  installments_total: z.number().int().positive(),
  installments_paid: z.number().int().nonnegative().optional().default(0),
  start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
  status: financingStatusSchema.default('active'),
  description: z.string().optional().nullable(),
  shared_with_family: z.boolean().optional(),
});

// Zod 4: `.partial()` mantem o `.default()` dos campos; sem este `.extend`, um PUT parcial voltaria
// estes campos para o padrao do create. No update, campo omitido = nao mexer.
export const updateFinancingSchema = financingSchema.partial().extend({
  installments_paid: z.number().int().nonnegative().optional(),
  status: financingStatusSchema.optional(),
});

/** Atualizar o saldo devedor: o pagamento em si aparece nas transacoes da conta, aqui so se corrige o que o banco diz que falta. */
export const updateFinancingBalanceSchema = z.object({
  outstanding_amount: z.number().nonnegative().describe('Saldo devedor atual'),
  installments_paid: z.number().int().nonnegative().optional().describe('Parcelas ja pagas; sem valor, mantem as atuais'),
});
