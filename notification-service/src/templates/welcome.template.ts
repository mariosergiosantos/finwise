import { paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

export type WelcomeTemplateData = {
  displayName: string;
  email: string;
};

export const welcomeTemplate: EmailTemplate<WelcomeTemplateData> = (data) => {
  const subject = 'Bem-vindo(a) ao FinWise!';

  const { html, text } = renderEmail({
    preheader: 'Sua conta foi criada. Comece organizando suas finanças.',
    title: subject,
    blocks: [
      paragraph(`Olá, ${data.displayName}!`),
      paragraph('Sua conta FinWise foi criada com sucesso usando o e-mail ', { strong: data.email }, '.'),
      paragraph('Acesse sua conta e comece a organizar suas finanças.'),
    ],
    cta: { label: 'Abrir o FinWise', path: '/dashboard', fallback: ['Acesse o FinWise com esse e-mail para começar.'] },
  });

  return { subject, html, text };
};
