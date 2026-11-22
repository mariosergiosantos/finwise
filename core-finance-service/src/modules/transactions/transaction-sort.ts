import type { Prisma } from '@prisma/client';

/** Campos pelos quais a lista de transacoes pode ser ordenada (o nome da coluna no banco nao vaza para a API). */
export type TransactionSortField = 'date' | 'amount' | 'description' | 'category' | 'account';
export type TransactionSortOrder = 'asc' | 'desc';

/** Valor e data abrem pelo maior/mais recente; texto abre de A a Z. */
const DEFAULT_ORDER: Record<TransactionSortField, TransactionSortOrder> = {
  date: 'desc',
  amount: 'desc',
  description: 'asc',
  category: 'asc',
  account: 'asc',
};

const NEWEST_FIRST: Prisma.TransactionOrderByWithRelationInput[] = [{ transactionDate: 'desc' }, { createdAt: 'desc' }];

/**
 * Ordem da listagem e da exportacao (a exportacao mostra o que a lista mostra). Sem escolha, e a de sempre.
 * Com escolha, desempata por data recente e, no fim, pelo id: sem isso linhas iguais trocam de pagina entre
 * uma consulta e outra e a paginacao repete ou pula transacoes.
 */
export function listOrderBy(filters: { sort?: TransactionSortField; order?: TransactionSortOrder }): Prisma.TransactionOrderByWithRelationInput[] {
  const { sort } = filters;
  if (!sort) return NEWEST_FIRST;
  const order = filters.order ?? DEFAULT_ORDER[sort];

  if (sort === 'date') return [{ transactionDate: order }, { createdAt: order }, { id: 'asc' }];
  const primary: Prisma.TransactionOrderByWithRelationInput =
    sort === 'category' ? { category: { name: order } } : sort === 'account' ? { account: { name: order } } : { [sort]: order };
  return [primary, ...NEWEST_FIRST, { id: 'asc' }];
}
