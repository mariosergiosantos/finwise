import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const accountTypeSchema = z.enum(['checking', 'savings', 'credit_card', 'cash', 'other', 'investment']);

export const createAccountSchema = z.object({
  name: z.string().min(1),
  type: accountTypeSchema.optional().default('other'),
  // Obrigatoria: toda conta pertence a uma instituicao (no update, so pode trocar, nunca remover).
  institutionId: z.string().uuid(),
  color: z.string().optional().nullable(),
  // A conta nasce zerada e o saldo vem das transacoes. O saldo informado aqui nao e "saldo inicial":
  // vira uma transacao de ajuste (fora dos totais), igual ao botao "Ajustar saldo". Cartao nao aceita.
  openingBalance: z.number().finite().optional(),
  sharedWithFamily: z.boolean().optional().default(false),
});

// Depois de criada, o saldo so muda pelo ajuste (POST /:id/adjust-balance): o update ignora o campo.
export const updateAccountSchema = createAccountSchema.omit({ openingBalance: true }).partial().extend({
  // Sem default no update: omitir o campo nao pode descompartilhar a conta.
  sharedWithFamily: z.boolean().optional(),
  // So para contas antigas, que ainda podem ter saldo inicial; contas novas nunca o recebem.
  initialBalance: z.number().optional(),
});

export const adjustBalanceSchema = z.object({
  /** O saldo que a conta tem de verdade hoje (pode ser negativo). */
  balance: z.number().finite(),
  /** Dia do ajuste (AAAA-MM-DD); sem ele vale hoje. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export const accountParamsSchema = z.object({
  id: z.string().uuid(),
});

export const listAccountsQuerySchema = z.object({
  // Nao usar z.coerce.boolean(): Boolean('false') e true. A query chega como string. Aceita tambem
  // o booleano ja convertido: a rota valida e substitui request.query, e o controller valida de novo.
  includeArchived: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),
  scope: scopeParamSchema,
});
