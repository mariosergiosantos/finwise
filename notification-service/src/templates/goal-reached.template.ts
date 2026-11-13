import { formatMoney } from './email/format';
import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type GoalReachedTemplateData = {
  goalName: string;
  targetAmount: number;
};

export const goalReachedTemplate: EmailTemplate<GoalReachedTemplateData> = (data) => {
  const subject = `Meta "${data.goalName}" atingida!`;

  const { html, text } = renderEmail({
    preheader: `Parabéns! Você atingiu a meta ${data.goalName}.`,
    title: subject,
    blocks: [paragraph('Parabéns! Você atingiu sua meta ', { strong: data.goalName }, '.')],
    highlight: { label: 'Valor alvo', value: formatMoney(data.targetAmount), tone: 'positive' },
    cta: { label: 'Ver metas', path: '/goals', fallback: ['Abra Metas no FinWise para definir o próximo objetivo.'] },
  });

  return { subject, html, text };
};
