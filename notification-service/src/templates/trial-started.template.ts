import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type TrialStartedTemplateData = {
  trialEndsAt: string;
  /** Nome do plano do trial (Pro ou Família). Pedidos antigos não mandam: vale 'Pro'. */
  planName?: string;
};

export const DEFAULT_TRIAL_PLAN_NAME = 'Pro';

export const trialStartedTemplate: EmailTemplate<TrialStartedTemplateData> = (data) => {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  const subject = `Seu trial ${planName} de 7 dias comecou`;

  const html = renderLayout(
    subject,
    `<p>Seu periodo de testes do plano ${planName} comecou e vai ate <strong>${data.trialEndsAt}</strong>.</p>
     <p>Aproveite todos os recursos premium durante o trial.</p>`,
  );

  const text = `Seu periodo de testes do plano ${planName} comecou e vai ate ${data.trialEndsAt}.\nAproveite todos os recursos premium durante o trial.`;

  return { subject, html, text };
};
