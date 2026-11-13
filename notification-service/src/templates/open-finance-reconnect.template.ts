import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type OpenFinanceReconnectTemplateData = {
  institution: string;
};

export const openFinanceReconnectTemplate: EmailTemplate<OpenFinanceReconnectTemplateData> = (data) => {
  const subject = `Reconecte ${data.institution} no FinWise`;

  const { html, text } = renderEmail({
    preheader: 'A conexão parou de atualizar. Reconecte para manter saldos e transações em dia.',
    title: subject,
    blocks: [
      paragraph('A conexão com ', { strong: data.institution }, ' parou de atualizar.'),
      paragraph('Reconecte para manter saldos e transações em dia.'),
    ],
    cta: { label: 'Reconectar', path: '/accounts', fallback: ['Entre no FinWise, abra Contas e reconecte.'] },
  });

  return { subject, html, text };
};
