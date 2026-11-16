import { z } from 'zod';

/** Mesma semantica do `scope` do core-finance e do wealth: self (padrao), family ou o id de um membro. */
export const chatScopeSchema = z
  .union([z.literal('self'), z.literal('family'), z.string().uuid()])
  .default('self');

export const MAX_MESSAGE_LENGTH = 1000;

export const postMessageBodySchema = z.object({
  conversationId: z.string().uuid().optional(),
  content: z.string().trim().min(1, 'Escreva uma pergunta.').max(MAX_MESSAGE_LENGTH, `Use no máximo ${MAX_MESSAGE_LENGTH} caracteres.`),
  scope: chatScopeSchema,
});

export const conversationParamsSchema = z.object({ id: z.string().uuid() });

export type PostMessageBody = z.infer<typeof postMessageBodySchema>;
