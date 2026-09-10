import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type PlanChangedTemplateData = {
  previousPlanName: string;
  newPlanName: string;
  effectiveDate: string;
  direction: 'upgrade' | 'downgrade';
};

export const planChangedTemplate: EmailTemplate<PlanChangedTemplateData> = (data) => {
  const subject = `Seu plano FinWise foi atualizado para ${data.newPlanName}`;

  const directionMessage =
    data.direction === 'upgrade'
      ? 'Aproveite os novos recursos disponiveis no seu plano!'
      : 'Alguns recursos do plano anterior podem ter sido desabilitados.';

  const html = renderLayout(
    subject,
    `<p>Seu plano mudou de <strong>${data.previousPlanName}</strong> para <strong>${data.newPlanName}</strong> em ${data.effectiveDate}.</p>
     <p>${directionMessage}</p>`,
  );

  const text = `Seu plano mudou de ${data.previousPlanName} para ${data.newPlanName} em ${data.effectiveDate}.\n${directionMessage}`;

  return { subject, html, text };
};
