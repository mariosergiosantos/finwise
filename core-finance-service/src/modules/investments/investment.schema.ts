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

// Texto de busca opcional: sem espacos nas pontas e, se ficar vazio, e ignorado.
const optionalSearchSchema = z
  .string()
  .trim()
  .max(100)
  .transform((value) => (value === '' ? undefined : value))
  .optional();

export const listInvestmentsSchema = paginationSchema.extend({
  type: investmentTypeSchema.optional().describe('Tipo de alocacao'),
  status: investmentStatusSchema.optional().describe('Status explicito; vence includeRedeemed'),
  // Aceita tambem boolean: o Fastify ja parseia a query com este schema e o controller
  // parseia de novo, entao o schema precisa ser idempotente.
  includeRedeemed: z
    .union([z.boolean(), z.enum(['true', 'false']).transform((value) => value === 'true')])
    .default(false)
    .describe('Inclui investimentos resgatados; por padrao ficam de fora'),
  search: optionalSearchSchema.describe('Filtra pelo nome (contem, sem diferenciar maiusculas)'),
  institution: optionalSearchSchema.describe('Filtra pela instituicao (contem, sem diferenciar maiusculas)'),
  scope: scopeParamSchema,
});

/** Resumo da carteira, opcionalmente restrito pelos mesmos filtros de nome, instituicao e tipo da lista. */
export const summaryInvestmentsSchema = listInvestmentsSchema.pick({
  type: true,
  search: true,
  institution: true,
  scope: true,
});

export const investmentSchema = z.object({
  name: z.string().min(1).describe('Nome do investimento'),
  type: investmentTypeSchema.default('fixed_income'),
  institution: z.string().min(1).optional().nullable(),
  institution_id: z.string().uuid().optional().nullable(),
  account_id: z.string().uuid().optional().nullable(),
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

// Zod 4: `.partial()` mantem o `.default()` dos campos; sem este `.extend`, um PUT parcial voltaria
// estes campos para o padrao do create. No update, campo omitido = nao mexer.
export const updateInvestmentSchema = investmentSchema.partial().extend({
  type: investmentTypeSchema.optional(),
  status: investmentStatusSchema.optional(),
});
