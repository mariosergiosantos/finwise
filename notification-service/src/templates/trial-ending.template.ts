import { formatDateTime } from './email/format';
import { note, paragraph, renderEmail } from './layout';
import { DEFAULT_TRIAL_PLAN_NAME } from './trial-started.template';
import type { EmailTemplate } from './types';

export type TrialEndingTemplateData = {
  trialEndsAt: string;
  /** Pro ou Família. Sem o campo, vale 'Pro' (mesmo padrão do trial-started). */
  planName?: string;
};

/**
 * Enviado pelo job do billing-service até 48h antes do fim do teste. Sem ele, o teste acabava
 * em silêncio e a pessoa só percebia quando as telas pagas voltavam a ficar trancadas.
 */
export const trialEndingTemplate: EmailTemplate<TrialEndingTemplateData> = (data) => {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  const subject = `Seu teste grátis do ${planName} acaba em breve`;

  const { html, text } = renderEmail({
    preheader: `Assine o ${planName} para não perder o que você configurou nesses dias.`,
    title: subject,
    blocks: [
      paragraph('Seu teste grátis do plano ', { strong: planName }, ' está chegando ao fim.'),
      paragraph(
        'Depois disso a sua conta volta para o Gratuito: importação, insights da IA e o restante dos recursos pagos ficam trancados. Seus dados continuam lá.',
      ),
      note('Você não será cobrado automaticamente: só assina se quiser.'),
    ],
    highlight: { label: 'Termina em', value: formatDateTime(data.trialEndsAt) },
    cta: {
      label: `Assinar o ${planName}`,
      path: '/settings?tab=plan',
      fallback: ['Acesse Configurações > Plano no FinWise para assinar.'],
    },
  });

  return { subject, html, text };
};
