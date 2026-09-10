import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type TrialStartedTemplateData = {
  trialEndsAt: string;
};

export const trialStartedTemplate: EmailTemplate<TrialStartedTemplateData> = (data) => {
  const subject = 'Seu trial Pro de 7 dias comecou';

  const html = renderLayout(
    subject,
    `<p>Seu periodo de testes do plano Pro comecou e vai ate <strong>${data.trialEndsAt}</strong>.</p>
     <p>Aproveite todos os recursos premium durante o trial.</p>`,
  );

  const text = `Seu periodo de testes do plano Pro comecou e vai ate ${data.trialEndsAt}.\nAproveite todos os recursos premium durante o trial.`;

  return { subject, html, text };
};
