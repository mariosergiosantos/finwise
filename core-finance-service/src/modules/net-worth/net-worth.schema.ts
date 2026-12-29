import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const netWorthHistoryQuerySchema = z.object({
  scope: scopeParamSchema,
  months: z.coerce.number().int().min(1).max(12).optional().default(12).describe('Quantos meses, terminando no atual (1-12)'),
});
