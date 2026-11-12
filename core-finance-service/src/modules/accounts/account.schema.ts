import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const accountTypeSchema = z.enum(['checking', 'savings', 'credit_card', 'cash', 'other']);

export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: accountTypeSchema.optional().default('other'),
  institutionId: z.string().uuid().optional().nullable(),
  color: z.string().optional().nullable(),
  initialBalance: z.number().optional().default(0),
  sharedWithFamily: z.boolean().optional().default(false),
});

export const updateAccountSchema = createAccountSchema.partial().extend({
  // Sem default no update: omitir o campo nao pode descompartilhar a conta.
  sharedWithFamily: z.boolean().optional(),
});

export const accountParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listAccountsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().optional().default(false),
  scope: scopeParamSchema,
});
