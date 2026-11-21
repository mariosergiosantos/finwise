import { z } from 'zod';

const movementKindSchema = z.enum(['contribution', 'withdrawal', 'yield', 'loss']);

/** Aporte e resgate podem mover dinheiro de/para uma conta; rendimento e perda so ajustam o valor atual. */
const MOVES_MONEY = new Set<z.infer<typeof movementKindSchema>>(['contribution', 'withdrawal']);

export const createInvestmentMovementSchema = z
  .object({
    kind: movementKindSchema.describe('contribution = aporte, withdrawal = resgate, yield = rendimento, loss = perda'),
    amount: z.number().positive().max(999_999_999_999).describe('Valor do movimento, sempre positivo'),
    occurred_at: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Data do movimento; sem valor, hoje'),
    note: z.string().trim().max(200).optional().nullable(),
    account_id: z.string().uuid().optional().nullable().describe('Conta de origem (aporte) ou de destino (resgate)'),
  })
  .refine((value) => !value.account_id || MOVES_MONEY.has(value.kind), {
    path: ['account_id'],
    message: 'Rendimento e perda nao movem dinheiro entre contas.',
  });

export const investmentMovementParamsSchema = z.object({
  id: z.string().uuid(),
  movementId: z.string().uuid(),
});

export type CreateInvestmentMovementBody = z.infer<typeof createInvestmentMovementSchema>;
