import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';

export const cashForecastQuerySchema = z.object({
  scope: scopeParamSchema,
  days: z.coerce.number().int().min(7).max(90).default(30).describe('Quantos dias a frente (7 a 90)'),
});

export const forecastItemKeySchema = z.object({
  itemKey: z.string().trim().min(1).max(300).describe('`key` do item, como veio na previsao'),
});
