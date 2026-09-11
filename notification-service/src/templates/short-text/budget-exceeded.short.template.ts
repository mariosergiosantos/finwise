import type { BudgetExceededTemplateData } from '../budget-exceeded.template';

function formatCurrency(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export function budgetExceededShortTemplate(data: BudgetExceededTemplateData): { body: string } {
  const period = `${String(data.month).padStart(2, '0')}/${data.year}`;

  return {
    body: `FinWise: voce estourou o orcamento de ${data.categoryName} (${period}). Limite R$ ${formatCurrency(data.monthlyLimit)}, gasto R$ ${formatCurrency(data.actualSpent)}.`,
  };
}
