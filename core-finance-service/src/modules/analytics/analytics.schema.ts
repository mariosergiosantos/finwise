import { scopeParamSchema } from '../../lib/data-scope';
import { z } from 'zod';
import { monthYearQuerySchema } from '../../lib/schemas';

export const analyticsQuerySchema = monthYearQuerySchema.extend({ scope: scopeParamSchema });

/** Fluxo de caixa: os 6 meses terminando no mes escolhido (padrao: o atual). */
export const summaryQuerySchema = z.object({
  scope: scopeParamSchema,
  month: z.coerce.number().int().min(1).max(12).optional().describe('Ultimo mes do periodo (1-12); padrao: o atual'),
  year: z.coerce.number().int().min(2000).optional().describe('Ano do ultimo mes; padrao: o atual'),
});
