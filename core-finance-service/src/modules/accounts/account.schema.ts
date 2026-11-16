import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const accountTypeSchema = z.enum(['checking', 'savings', 'credit_card', 'cash', 'other', 'investment']);

export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: accountTypeSchema.optional().default('other'),
  // Obrigatoria: toda conta pertence a uma instituicao (no update, so pode trocar, nunca remover).
  institutionId: z.string().uuid(),
  color: z.string().optional().nullable(),
  // Sem saldo inicial: a conta nasce zerada e o saldo vem das transacoes.
  sharedWithFamily: z.boolean().optional().default(false),
});

export const updateAccountSchema = createAccountSchema.partial().extend({
  // Sem default no update: omitir o campo nao pode descompartilhar a conta.
  sharedWithFamily: z.boolean().optional(),
  // So para contas antigas, que ainda podem ter saldo inicial; contas novas nunca o recebem.
  initialBalance: z.number().optional(),
});

export const accountParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listAccountsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().optional().default(false),
  scope: scopeParamSchema,
});
