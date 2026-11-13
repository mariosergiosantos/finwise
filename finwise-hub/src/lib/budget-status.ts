/**
 * A partir deste percentual do limite (arredondado, como é exibido), o orçamento passa a
 * pedir atenção (selo e barra em âmbar). Mesmo critério das telas de Orçamentos e do painel.
 */
export const BUDGET_ATTENTION_PERCENT = 80;

interface BudgetUsage {
  limit: number;
  spent: number;
}

/**
 * Todos os orçamentos (com limite definido) estão abaixo do ponto de atenção.
 * Lista vazia não conta como "tudo bem": não há o que comemorar sem orçamento.
 */
export function allBudgetsWithinLimit(budgets: BudgetUsage[]): boolean {
  const withLimit = budgets.filter((budget) => budget.limit > 0);
  return withLimit.length > 0 && withLimit.every((budget) => Math.round((budget.spent / budget.limit) * 100) < BUDGET_ATTENTION_PERCENT);
}
