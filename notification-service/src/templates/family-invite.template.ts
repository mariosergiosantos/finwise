import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type FamilyInviteTemplateData = {
  ownerName: string;
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const familyInviteTemplate: EmailTemplate<FamilyInviteTemplateData> = (data) => {
  const subject = 'Voce foi convidado para um grupo familiar no FinWise';

  const html = renderLayout(
    subject,
    `<p><strong>${escapeHtml(data.ownerName)}</strong> convidou voce para o grupo familiar no FinWise.</p>
     <p>Ao aceitar, voce passa a usar o plano Familia e pode escolher quais contas compartilhar com o grupo.</p>
     <p>Para aceitar ou recusar, acesse <strong>Configuracoes &gt; Familia</strong> no FinWise.</p>`,
  );

  const text = `${data.ownerName} convidou voce para o grupo familiar no FinWise.\n`
    + 'Ao aceitar, voce passa a usar o plano Familia e pode escolher quais contas compartilhar com o grupo.\n'
    + 'Para aceitar ou recusar, acesse Configuracoes > Familia no FinWise.';

  return { subject, html, text };
};
