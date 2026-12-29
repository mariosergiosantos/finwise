import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const accountTypeSchema = z.enum(['checking', 'savings', 'credit_card', 'cash', 'other', 'investment']);

const dayOfMonth = z.number().int().min(1).max(31);

/** Fechamento e vencimento definem o ciclo juntos: um sem o outro nao diz em que fatura a compra cai. */
function cycleComplete(data: { closingDay?: number | null; dueDay?: number | null }): boolean {
  return (data.closingDay === undefined) === (data.dueDay === undefined) && (data.closingDay === null) === (data.dueDay === null);
}
const CYCLE_MESSAGE = { message: 'Informe o dia de fechamento e o de vencimento juntos.', path: ['dueDay'] };

const createAccountBase = z.object({
  name: z.string().min(1),
  type: accountTypeSchema.optional().default('other'),
  // Obrigatoria: toda conta pertence a uma instituicao (no update, so pode trocar, nunca remover).
  institutionId: z.string().uuid(),
  color: z.string().optional().nullable(),
  // A conta nasce zerada e o saldo vem das transacoes. O saldo informado aqui nao e "saldo inicial":
  // vira uma transacao de ajuste (fora dos totais), igual ao botao "Ajustar saldo". Cartao nao aceita.
  openingBalance: z.number().finite().optional(),
  sharedWithFamily: z.boolean().optional().default(false),
  // So cartao de credito (o resto e ignorado no service). Cartao conectado aceita o ciclo; o limite vem do banco.
  closingDay: dayOfMonth.optional(),
  dueDay: dayOfMonth.optional(),
  creditLimit: z.number().finite().min(0).optional(),
});

export const createAccountSchema = createAccountBase.refine(cycleComplete, CYCLE_MESSAGE);

// Depois de criada, o saldo so muda pelo ajuste (POST /:id/adjust-balance): o update ignora o campo.
// Zod 4: `.partial()` mantem o `.default()` dos campos; sem default no update, omitir um campo nao
// pode mudar a conta (ex. voltar um cartao para 'other' ou descompartilhar).
export const updateAccountSchema = createAccountBase.omit({ openingBalance: true }).partial().extend({
  type: accountTypeSchema.optional(),
  sharedWithFamily: z.boolean().optional(),
  // So para contas antigas, que ainda podem ter saldo inicial; contas novas nunca o recebem.
  initialBalance: z.number().optional(),
  // null limpa o ciclo / o limite.
  closingDay: dayOfMonth.nullable().optional(),
  dueDay: dayOfMonth.nullable().optional(),
  creditLimit: z.number().finite().min(0).nullable().optional(),
}).refine(cycleComplete, CYCLE_MESSAGE);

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
