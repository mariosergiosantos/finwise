import { z } from 'zod';
import { paginationSchema } from '../../lib/schemas';

export const listTransactionsSchema = paginationSchema.extend({
  category_id: z.string().optional().describe('Filtrar por nome ou ID da categoria'),
  status: z.enum(['pending', 'confirmed', 'review']).optional().describe('Filtrar por status da transação'),
});

export const uploadTransactionSchema = z.object({
  // Multipart body validation for @fastify/multipart is slightly different,
  // but if we are using it with a simple file, we usually don't validate the body fields here
  // unless we are using it for JSON fields sent along with the file.
  // For now, we'll leave it empty or add fields if they are sent.
});
