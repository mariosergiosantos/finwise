import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type PaymentConfirmedTemplateData = {
  amount: number;
  currency: string;
  periodEnd: string;
  hostedInvoiceUrl: string | null;
};

function formatAmount(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

export const paymentConfirmedTemplate: EmailTemplate<PaymentConfirmedTemplateData> = (data) => {
  const subject = 'Pagamento confirmado — FinWise';
  const formattedAmount = formatAmount(data.amount, data.currency);
  const linkHtml = data.hostedInvoiceUrl
    ? `<p><a href="${data.hostedInvoiceUrl}" style="color:#0F62FE;">Ver recibo completo</a></p>`
    : '';

  const html = renderLayout(
    subject,
    `<p>Recebemos seu pagamento de <strong>${formattedAmount}</strong>.</p>
     <p>Seu acesso está garantido até ${data.periodEnd}.</p>
     ${linkHtml}`,
  );

  const text = `Recebemos seu pagamento de ${formattedAmount}. Seu acesso está garantido até ${data.periodEnd}.`
    + (data.hostedInvoiceUrl ? `\nRecibo: ${data.hostedInvoiceUrl}` : '');

  return { subject, html, text };
};
