import { formatMoney, formatPeriod } from './email/format';
import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type BudgetExceededTemplateData = {
  categoryName: string;
  monthlyLimit: number;
  actualSpent: number;
  month: number;
  year: number;
};

export const budgetExceededTemplate: EmailTemplate<BudgetExceededTemplateData> = (data) => {
  const subject = `Orçamento de ${data.categoryName} estourado`;
  const period = formatPeriod(data.month, data.year);

  const { html, text } = renderEmail({
    preheader: `Você passou do limite de ${data.categoryName} em ${period}.`,
    title: subject,
    blocks: [
      paragraph(
        'Você ultrapassou o limite mensal de ',
        { strong: formatMoney(data.monthlyLimit) },
        ' na categoria ',
        { strong: data.categoryName },
        ` (${period}).`,
      ),
    ],
    highlight: {
      label: 'Gasto atual',
      value: formatMoney(data.actualSpent),
      hint: `de ${formatMoney(data.monthlyLimit)}`,
      tone: 'negative',
    },
    cta: { label: 'Ver orçamentos', path: '/budgets', fallback: ['Abra Orçamentos no FinWise para ajustar o limite ou revisar os gastos.'] },
  });

  return { subject, html, text };
};
