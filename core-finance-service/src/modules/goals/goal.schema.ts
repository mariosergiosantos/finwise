import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const goalTypeSchema = z.enum(['savings', 'debt_payoff', 'spending_limit', 'income']);

export const goalStatusSchema = z.enum(['active', 'completed', 'archived']);

const goalBaseSchema = z.object({
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  type: goalTypeSchema.optional().default('savings'),
  targetAmount: z.number().positive(),
  startDate: z.coerce.date().optional(),
  targetDate: z.coerce.date().optional().nullable(),
  accountId: z.string().uuid().optional().nullable(),
  categoryId: z.string().uuid().optional().nullable(),
  color: z.string().optional().nullable(),
  icon: z.string().optional().nullable(),
  sharedWithFamily: z.boolean().optional(),
});

export const GOAL_DATES_MESSAGE = 'A data alvo não pode ser anterior à data de início.';

/**
 * Data alvo antes do inicio nao faz sentido (mesmo dia vale). O create confere aqui quando as duas
 * vem; sem startDate (o hub nunca manda), o service confere contra hoje no Brasil. O update fica todo
 * com o service, que so confere quando uma das datas muda em relacao ao gravado.
 */
export function goalDatesInOrder(startDate: Date | undefined, targetDate: Date | null | undefined): boolean {
  if (!startDate || !targetDate) return true;
  return targetDate.getTime() >= startDate.getTime();
}

const datesInOrder = (data: { startDate?: Date; targetDate?: Date | null }) => goalDatesInOrder(data.startDate, data.targetDate);
const DATES_ISSUE = { message: GOAL_DATES_MESSAGE, path: ['targetDate'] };

export const createGoalSchema = goalBaseSchema.refine(datesInOrder, DATES_ISSUE);

// Zod 4: `.partial()` mantem o `.default()` dos campos; sem este `.extend`, um PUT parcial voltaria
// estes campos para o padrao do create. No update, campo omitido = nao mexer.
export const updateGoalSchema = goalBaseSchema.partial().extend({
  type: goalTypeSchema.optional(),
});

export const goalParamsSchema = z.object({ id: z.string().uuid() });

export const goalContributionParamsSchema = z.object({
  id: z.string().uuid(),
  contributionId: z.string().uuid(),
});

export const listGoalsQuerySchema = z.object({
  status: goalStatusSchema.optional(),
  // Nao usar z.coerce.boolean(): Boolean('false') e true. A query chega como string. Aceita tambem
  // o booleano ja convertido: a rota valida e substitui request.query, e o controller valida de novo.
  includeArchived: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .default(false)
    .transform((value) => value === true || value === 'true'),
  scope: scopeParamSchema,
});

export const createGoalContributionSchema = z.object({
  amount: z.number().positive(),
  note: z.string().optional().nullable(),
  contributedAt: z.coerce.date().optional(),
  // Conta de onde saiu o dinheiro. Opcional: sem ela o aporte so soma no progresso da meta (dinheiro
  // que ja estava guardado). Com ela, o aporte tambem move o saldo das contas.
  fromAccountId: z.string().uuid().optional().nullable(),
});
