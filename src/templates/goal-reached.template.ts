import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type GoalReachedTemplateData = {
  goalName: string;
  targetAmount: number;
};

function formatCurrency(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

export const goalReachedTemplate: EmailTemplate<GoalReachedTemplateData> = (data) => {
  const subject = `Meta "${data.goalName}" atingida!`;

  const html = renderLayout(
    subject,
    `<p>Parabens! Voce atingiu sua meta <strong>${data.goalName}</strong>.</p>
     <p>Valor alvo: <strong>R$ ${formatCurrency(data.targetAmount)}</strong>.</p>`,
  );

  const text = `Parabens! Voce atingiu sua meta ${data.goalName}.\nValor alvo: R$ ${formatCurrency(data.targetAmount)}.`;

  return { subject, html, text };
};
