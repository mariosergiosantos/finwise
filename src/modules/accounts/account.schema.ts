import { z } from 'zod';

export const accountTypeSchema = z.enum(['checking', 'savings', 'credit_card', 'cash', 'other']);

export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: accountTypeSchema.optional().default('other'),
  institutionName: z.string().optional().nullable(),
  color: z.string().optional().nullable(),
  initialBalance: z.number().optional().default(0),
});

export const updateAccountSchema = createAccountSchema.partial();

export const accountParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listAccountsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().optional().default(false),
});
