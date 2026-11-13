import { formatMoney } from '../email/format';
import type { BudgetExceededTemplateData } from '../budget-exceeded.template';

export function budgetExceededShortTemplate(data: BudgetExceededTemplateData): { body: string } {
  const period = `${String(data.month).padStart(2, '0')}/${data.year}`;

  return {
    body: `FinWise: você estourou o orçamento de ${data.categoryName} (${period}). Limite ${formatMoney(data.monthlyLimit)}, gasto ${formatMoney(data.actualSpent)}.`,
  };
}
