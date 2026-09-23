import { scopeParamSchema } from '../../lib/data-scope';
import { monthYearQuerySchema } from '../../lib/schemas';

export const analyticsQuerySchema = monthYearQuerySchema.extend({ scope: scopeParamSchema });
