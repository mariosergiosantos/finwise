import { z } from 'zod';

export { scopeQuerySchema } from '../../lib/data-scope';

export const suggestionParamsSchema = z.object({ id: z.string().uuid() });
