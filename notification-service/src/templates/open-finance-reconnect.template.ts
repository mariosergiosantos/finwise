import { renderLayout } from './layout';
import { escapeHtml } from './family-invite.template';
import type { EmailTemplate } from './types';

export type OpenFinanceReconnectTemplateData = {
  institution: string;
};

export const openFinanceReconnectTemplate: EmailTemplate<OpenFinanceReconnectTemplateData> = (data) => {
  const subject = `Reconecte ${data.institution} no FinWise`;

  const html = renderLayout(
    escapeHtml(subject),
    `<p>A conexao com <strong>${escapeHtml(data.institution)}</strong> parou de atualizar.</p>
     <p>Entre no FinWise, abra Contas e reconecte para manter saldos e transacoes em dia.</p>`,
  );

  const text = `A conexao com ${data.institution} parou de atualizar. Entre no FinWise, abra Contas e reconecte para manter saldos e transacoes em dia.`;

  return { subject, html, text };
};
