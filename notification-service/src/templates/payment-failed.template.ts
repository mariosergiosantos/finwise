import { note, paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type PaymentFailedTemplateData = {
  eventId: string;
};

export const paymentFailedTemplate: EmailTemplate<PaymentFailedTemplateData> = () => {
  const subject = 'Não conseguimos processar seu pagamento — FinWise';

  const { html, text } = renderEmail({
    preheader: 'Atualize seu método de pagamento para não perder o acesso.',
    title: 'Não conseguimos processar seu pagamento',
    blocks: [
      paragraph('Houve uma falha ao cobrar sua assinatura.'),
      paragraph('Atualize seu método de pagamento para evitar a interrupção do seu acesso aos recursos pagos.'),
      note('Se você já atualizou, desconsidere este aviso.'),
    ],
    cta: {
      label: 'Atualizar pagamento',
      path: '/settings?tab=plan',
      fallback: ['No FinWise, abra Configurações > Plano e atualize o método de pagamento.'],
    },
  });

  return { subject, html, text };
};
