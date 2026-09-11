import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type PaymentFailedTemplateData = {
  eventId: string;
};

export const paymentFailedTemplate: EmailTemplate<PaymentFailedTemplateData> = () => {
  const subject = 'Não conseguimos processar seu pagamento — FinWise';

  const html = renderLayout(
    subject,
    `<p>Houve uma falha ao cobrar sua assinatura.</p>
     <p>Atualize seu método de pagamento para evitar a interrupção do seu acesso aos recursos pagos.</p>`,
  );

  const text = 'Houve uma falha ao cobrar sua assinatura. Atualize seu método de pagamento '
    + 'para evitar a interrupção do seu acesso aos recursos pagos.';

  return { subject, html, text };
};
