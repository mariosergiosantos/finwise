import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type BudgetExceededTemplateData = {
  categoryName: string;
  monthlyLimit: number;
  actualSpent: number;
  month: number;
  year: number;
};

function formatCurrency(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export const budgetExceededTemplate: EmailTemplate<BudgetExceededTemplateData> = (data) => {
  const subject = `Orcamento de ${data.categoryName} estourado`;
  const period = `${String(data.month).padStart(2, '0')}/${data.year}`;

  const html = renderLayout(
    subject,
    `<p>Voce ultrapassou o limite mensal de <strong>R$ ${formatCurrency(data.monthlyLimit)}</strong> na categoria <strong>${data.categoryName}</strong> (${period}).</p>
     <p>Gasto atual: <strong>R$ ${formatCurrency(data.actualSpent)}</strong>.</p>`,
  );

  const text = `Voce ultrapassou o limite mensal de R$ ${formatCurrency(data.monthlyLimit)} na categoria ${data.categoryName} (${period}).\nGasto atual: R$ ${formatCurrency(data.actualSpent)}.`;

  return { subject, html, text };
};
