import { z } from 'zod';

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();

const investmentPositionSchema = z.object({
  externalId: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['fixed_income', 'variable_income', 'private_pension', 'funds', 'savings', 'crypto', 'others']),
  issuer: z.string().nullable(),
  amount: z.number(),
  currentValue: z.number(),
  quantity: z.number().nullable(),
  unitValue: z.number().nullable(),
  startDate: dateOnly,
  endDate: dateOnly,
  status: z.enum(['active', 'redeemed', 'matured']),
  rate: z.number().nullable(),
  rateType: z.enum(['prefixado', 'posfixado', 'hibrido']).nullable(),
});

const financingPositionSchema = z.object({
  externalId: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['real_estate', 'vehicle', 'personal', 'education', 'other']),
  totalAmount: z.number(),
  outstandingAmount: z.number(),
  monthlyPayment: z.number(),
  cet: z.number().nullable(),
  installmentsTotal: z.number().int(),
  installmentsPaid: z.number().int(),
  startDate: dateOnly,
  endDate: dateOnly,
  status: z.enum(['active', 'paid_off', 'cancelled']),
});

export const syncPositionsSchema = z.object({
  userId: z.string().uuid(),
  connectionId: z.string().uuid(),
  institution: z.string().min(1),
  // Instituicao do core-finance-service que representa a conexao (opcional: pedidos antigos nao trazem).
  institutionId: z.string().uuid().optional(),
  // Conta de investimentos do core a que as posicoes ficam atreladas (opcional).
  accountId: z.string().uuid().optional(),
  investments: z.array(investmentPositionSchema),
  financings: z.array(financingPositionSchema),
});

export const deletePositionsQuerySchema = z.object({
  userId: z.string().uuid(),
  connectionId: z.string().uuid(),
});

export type SyncPositionsInput = z.infer<typeof syncPositionsSchema>;
