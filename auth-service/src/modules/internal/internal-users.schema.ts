import { z } from 'zod';

export const internalUserParamsSchema = z.object({
  id: z.string().uuid().describe('ID do usuario'),
});

export const internalUsersBatchBodySchema = z.object({
  ids: z.array(z.string().uuid()).min(1).max(10).describe('IDs dos usuarios (maximo 10)'),
});

export const internalUserByEmailQuerySchema = z.object({
  email: z.string().trim().toLowerCase().email().describe('E-mail do usuario'),
});
