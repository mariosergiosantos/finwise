import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type FamilyInviteTemplateData = {
  ownerName: string;
};

export const familyInviteTemplate: EmailTemplate<FamilyInviteTemplateData> = (data) => {
  const subject = 'Você foi convidado para um grupo familiar no FinWise';

  const { html, text } = renderEmail({
    preheader: `${data.ownerName} convidou você para o plano Família.`,
    title: subject,
    blocks: [
      paragraph({ strong: data.ownerName }, ' convidou você para o grupo familiar no FinWise.'),
      paragraph('Ao aceitar, você passa a usar o plano Família e pode escolher quais contas compartilhar com o grupo.'),
    ],
    cta: {
      label: 'Ver convite',
      path: '/settings?tab=family',
      fallback: ['Para aceitar ou recusar, acesse ', { strong: 'Configurações > Família' }, ' no FinWise.'],
    },
  });

  return { subject, html, text };
};
