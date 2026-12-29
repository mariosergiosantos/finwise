import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';
import { PERIODS } from './ai-tools.period';

/**
 * Contrato das ferramentas de consulta do chat com os dados (chamadas pelo ai-service).
 *
 * `userId` e `scope` vem do ai-service, que os tira do JWT do usuario e do pedido do front.
 * Nunca do modelo: nenhum argumento de ferramenta os carrega. O `scope` e validado aqui, por
 * `resolveDataScope`, contra o grupo familiar real do usuario.
 */
const identity = {
  userId: z.string().uuid(),
  scope: scopeParamSchema,
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato YYYY-MM-DD');

const periodFields = {
  // Sem padrao aqui: o resolvePeriod precisa saber se o periodo veio (datas sem periodo = "custom").
  period: z.enum(PERIODS).optional(),
  from: day.optional(),
  to: day.optional(),
};

const transactionFilters = {
  type: z.enum(['income', 'expense']).optional(),
  category: z.string().trim().min(1).max(60).optional(),
  account: z.string().trim().min(1).max(60).optional(),
  text: z.string().trim().min(1).max(40).optional(),
};

export const overviewBodySchema = z.object({ ...identity, ...periodFields });

export const searchTransactionsBodySchema = z.object({
  ...identity,
  ...periodFields,
  ...transactionFilters,
  minAmount: z.number().nonnegative().optional(),
  maxAmount: z.number().nonnegative().optional(),
  sortBy: z.enum(['date_desc', 'amount_desc', 'amount_asc']).default('date_desc'),
  limit: z.number().int().min(1).max(100).default(10),
});

export const AGGREGATE_GROUP_BY = ['category', 'subcategory', 'account', 'month', 'merchant', 'owner'] as const;

export const aggregateTransactionsBodySchema = z.object({
  ...identity,
  ...periodFields,
  ...transactionFilters,
  groupBy: z.enum(AGGREGATE_GROUP_BY),
  topN: z.number().int().min(1).max(20).default(10),
  compareWithPreviousPeriod: z.boolean().default(false),
});

export const categoriesBodySchema = z.object({
  ...identity,
  kind: z.enum(['income', 'expense']).optional(),
});

export const budgetsBodySchema = z.object({
  ...identity,
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
});

export const goalsBodySchema = z.object({
  ...identity,
  status: z.enum(['active', 'completed', 'archived']).optional(),
});

export const accountsBodySchema = z.object({ ...identity });

/** Validacao previa do escopo pelo ai-service, antes de gastar IA (so `userId` e `scope`). */
export const scopeBodySchema = z.object({ ...identity });

export const creditCardsBodySchema = z.object({
  ...identity,
  account: z.string().trim().min(1).max(60).optional(),
});

export const recurringBodySchema = z.object({ ...identity });

export const investmentsBodySchema = z.object({
  ...identity,
  groupBy: z.enum(['type', 'institution']).default('type'),
});

export const financingsBodySchema = z.object({
  ...identity,
  status: z.enum(['active', 'paid_off', 'cancelled']).default('active'),
});

export type OverviewArgs = z.infer<typeof overviewBodySchema>;
export type SearchTransactionsArgs = z.infer<typeof searchTransactionsBodySchema>;
export type AggregateTransactionsArgs = z.infer<typeof aggregateTransactionsBodySchema>;
export type CategoriesArgs = z.infer<typeof categoriesBodySchema>;
export type BudgetsArgs = z.infer<typeof budgetsBodySchema>;
export type GoalsArgs = z.infer<typeof goalsBodySchema>;
export type CreditCardsArgs = z.infer<typeof creditCardsBodySchema>;
export type InvestmentsArgs = z.infer<typeof investmentsBodySchema>;
export type FinancingsArgs = z.infer<typeof financingsBodySchema>;
