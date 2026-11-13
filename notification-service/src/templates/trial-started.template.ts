import { formatDate } from './email/format';
import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type TrialStartedTemplateData = {
  trialEndsAt: string;
  /** Nome do plano do trial (Pro ou Família). Pedidos antigos não mandam: vale 'Pro'. */
  planName?: string;
};

export const DEFAULT_TRIAL_PLAN_NAME = 'Pro';

export const trialStartedTemplate: EmailTemplate<TrialStartedTemplateData> = (data) => {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  const subject = `Seu trial ${planName} de 7 dias começou`;

  const { html, text } = renderEmail({
    preheader: `Aproveite todos os recursos do plano ${planName} durante o período de testes.`,
    title: subject,
    blocks: [
      paragraph('Seu período de testes do plano ', { strong: planName }, ' começou.'),
      paragraph('Aproveite todos os recursos premium durante o trial.'),
    ],
    highlight: { label: 'Termina em', value: formatDate(data.trialEndsAt) },
    cta: { label: 'Explorar o FinWise', path: '/dashboard', fallback: ['Acesse o FinWise para explorar os recursos do plano.'] },
  });

  return { subject, html, text };
};
