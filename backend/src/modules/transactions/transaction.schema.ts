import { z } from 'zod';
import { paginationSchema } from '../../lib/schemas';

export const listTransactionsSchema = paginationSchema.extend({
  month: z.coerce.number().min(1).max(12).optional().describe('Mês da consulta (1-12)'),
  year: z.coerce.number().min(2000).optional().describe('Ano da consulta'),
  category_id: z.string().uuid().optional().describe('Filtrar por UUID da categoria'),
  sub_category_id: z.string().uuid().optional().describe('Filtrar por UUID da subcategoria'),
  account: z.string().optional().describe('Filtrar por conta'),
  status: z.enum(['pending', 'confirmed', 'review']).optional().describe('Filtrar por status da transação'),
  search: z.string().optional().describe('Busca por descrição'),
  type: z.enum(['income', 'expense']).optional().describe('Filtrar por tipo da transação'),
});

export const uploadTransactionSchema = z.object({});

export const transactionSchema = z.object({
  description: z.string().min(1).describe('Descrição da transação'),
  amount: z.number().describe('Valor da transação'),
  type: z.enum(['income', 'expense']).describe('Tipo da transação'),
  categoryId: z.string().uuid().describe('UUID da categoria'),
  subCategoryId: z.string().uuid().nullable().optional().describe('UUID da subcategoria'),
  transactionDate: z.string().describe('Data da transação (YYYY-MM-DD)'),
  billingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe('Data de competência na fatura (YYYY-MM-DD). Em parcelas indica o mês de cobrança; nas demais, igual à transactionDate.'),
  status: z.enum(['pending', 'confirmed', 'review']).default('confirmed').describe('Status da transação'),
  account: z.string().optional().nullable().describe('Conta vinculada'),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado vinculado'),
});

const bulkTransactionItemSchema = transactionSchema.extend({
  categoryId: z.string().uuid().describe('UUID da categoria importada'),
  subCategoryId: z.string().uuid().describe('UUID da subcategoria importada'),
});

export const bulkTransactionSchema = z.object({
  transactions: z.array(bulkTransactionItemSchema),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado (aplica-se a todas do lote)'),
});

export const updateTransactionSchema = transactionSchema.partial();
