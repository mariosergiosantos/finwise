import type { CategoryBreakdownItem } from "@/hooks/useTransactions";

export interface NormalizedCategoryBreakdownItem {
  name: string;
  total: number;
  income: number;
  expense: number;
}

/**
 * Garante `income` e `expense` em cada item do resumo, preservando compatibilidade com
 * respostas antigas que trazem apenas `{ name, total }`.
 */
export function normalizeCategoryBreakdown(items: CategoryBreakdownItem[]): NormalizedCategoryBreakdownItem[] {
  return items.map((item) => {
    const income = item.income ?? 0;
    const expense = item.expense ?? (item.income === undefined ? item.total : 0);
    return {
      name: item.name,
      total: item.total,
      income,
      expense,
    };
  });
}
