import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

/**
 * Contrato das ferramentas de consulta do chat com os dados (chamadas pelo ai-service).
 * `userId` e `scope` vem do ai-service (JWT do usuario e pedido do front), nunca do modelo;
 * o `scope` e validado aqui por `resolveDataScope` contra o grupo familiar real.
 */
const identity = {
  userId: z.string().uuid(),
  scope: scopeParamSchema,
};

export const investmentsBodySchema = z.object({
  ...identity,
  groupBy: z.enum(['type', 'institution']).default('type'),
});

export const financingsBodySchema = z.object({
  ...identity,
  status: z.enum(['active', 'paid_off', 'cancelled']).default('active'),
});

export type InvestmentsArgs = z.infer<typeof investmentsBodySchema>;
export type FinancingsArgs = z.infer<typeof financingsBodySchema>;
