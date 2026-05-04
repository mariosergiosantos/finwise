import { z } from 'zod';
import { paginationSchema } from '../../lib/schemas';

export const listTransactionsSchema = paginationSchema.extend({
  category_id: z.string().optional().describe('Filtrar por nome ou ID da categoria'),
  status: z.enum(['pending', 'confirmed', 'review']).optional().describe('Filtrar por status da transação'),
});

export const uploadTransactionSchema = z.object({});

export const transactionSchema = z.object({
  description: z.string().min(1).describe('Descrição da transação'),
  amount: z.number().describe('Valor da transação'),
  type: z.enum(['income', 'expense']).describe('Tipo da transação'),
  category: z.string().min(1).describe('Categoria'),
  subCategory: z.string().optional().nullable().describe('Subcategoria'),
  transactionDate: z.string().describe('Data da transação (YYYY-MM-DD)'),
  status: z.enum(['pending', 'confirmed', 'review']).default('confirmed').describe('Status da transação'),
  account: z.string().optional().nullable().describe('Conta vinculada'),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado vinculado'),
});

export const bulkTransactionSchema = z.object({
  transactions: z.array(transactionSchema),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado (aplica-se a todas do lote)'),
});

export const updateTransactionSchema = transactionSchema.partial();
