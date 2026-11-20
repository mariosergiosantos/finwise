import { formatDateTime } from './email/format';
import { note, paragraph, renderEmail } from './layout';
import { DEFAULT_TRIAL_PLAN_NAME } from './trial-started.template';
import type { EmailTemplate } from './types';

export type TrialEndedTemplateData = {
  trialEndsAt: string;
  /** Pro ou Família. Sem o campo, vale 'Pro' (mesmo padrão do trial-started). */
  planName?: string;
};

/**
 * Enviado pelo job do billing-service depois que o teste terminou. O fim é aplicado em silêncio
 * (na leitura da assinatura): sem este aviso, as telas pagas só voltavam a ficar trancadas.
 */
export const trialEndedTemplate: EmailTemplate<TrialEndedTemplateData> = (data) => {
  const planName = data.planName ?? DEFAULT_TRIAL_PLAN_NAME;
  const subject = `Seu teste grátis do ${planName} terminou`;

  const { html, text } = renderEmail({
    preheader: 'Sua conta voltou para o Gratuito. Seus dados continuam lá.',
    title: subject,
    blocks: [
      paragraph('O teste grátis do plano ', { strong: planName }, ' terminou e a sua conta voltou para o Gratuito.'),
      paragraph(
        'Importação, insights da IA e o restante dos recursos pagos ficam trancados até você assinar. Seus dados continuam lá.',
      ),
      note('Você não foi cobrado: o teste não renova sozinho.'),
    ],
    highlight: { label: 'Terminou em', value: formatDateTime(data.trialEndsAt) },
    cta: {
      label: `Assinar o ${planName}`,
      path: '/settings?tab=plan',
      fallback: ['Acesse Configurações > Plano no FinWise para assinar.'],
    },
  });

  return { subject, html, text };
};
