import { z } from 'zod';

export const INCOME_PLAN_PRESETS = ['50-30-20', '60-20-20', '70-20-10', 'custom'] as const;

const percentSchema = z.number().int().min(0).max(100);

export const updateIncomePlanSchema = z
  .object({
    essentialPct: percentSchema.describe('Percentual da renda para gastos essenciais'),
    lifestylePct: percentSchema.describe('Percentual da renda para estilo de vida'),
    futurePct: percentSchema.describe('Percentual da renda para o futuro (metas e investimentos)'),
    preset: z.enum(INCOME_PLAN_PRESETS).optional().default('custom'),
  })
  .refine(
    (plan) => plan.essentialPct + plan.lifestylePct + plan.futurePct === 100,
    { message: 'Os três percentuais precisam somar 100%.', path: ['futurePct'] },
  );

export type UpdateIncomePlanInput = z.infer<typeof updateIncomePlanSchema>;
