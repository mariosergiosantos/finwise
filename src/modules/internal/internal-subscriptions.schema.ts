import { z } from 'zod';

export const internalSubscriptionParamsSchema = z.object({
  userId: z.string().uuid().describe('ID do usuário dono da assinatura'),
});
