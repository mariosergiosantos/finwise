import { z } from 'zod';

export const internalUserParamsSchema = z.object({
  id: z.string().uuid().describe('ID do usuario'),
});

export const internalUserByEmailQuerySchema = z.object({
  email: z.string().email().describe('E-mail do usuario'),
});
