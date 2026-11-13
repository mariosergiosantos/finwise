import { formatDate, formatMoney } from './email/format';
import { safeHttpsUrl } from './email/links';
import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type PaymentConfirmedTemplateData = {
  amount: number;
  currency: string;
  periodEnd: string;
  hostedInvoiceUrl: string | null;
};

export const paymentConfirmedTemplate: EmailTemplate<PaymentConfirmedTemplateData> = (data) => {
  const subject = 'Pagamento confirmado — FinWise';

  const { html, text } = renderEmail({
    preheader: 'Recebemos o seu pagamento. Seu acesso está garantido.',
    title: 'Pagamento confirmado',
    blocks: [
      paragraph('Recebemos seu pagamento. Seu acesso está garantido até ', { strong: formatDate(data.periodEnd) }, '.'),
    ],
    highlight: { label: 'Valor pago', value: formatMoney(data.amount, data.currency) },
    // O recibo e hospedado fora; so aceitamos https para nao abrir javascript: ou http: no href.
    cta: { label: 'Ver recibo completo', url: safeHttpsUrl(data.hostedInvoiceUrl) },
  });

  return { subject, html, text };
};
