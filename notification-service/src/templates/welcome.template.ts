import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

export type WelcomeTemplateData = {
  displayName: string;
  email: string;
};

export const welcomeTemplate: EmailTemplate<WelcomeTemplateData> = (data) => {
  const subject = 'Bem-vindo(a) ao FinWise!';

  const html = renderLayout(
    subject,
    `<p>Ola, ${data.displayName}!</p>
     <p>Sua conta FinWise foi criada com sucesso usando o e-mail <strong>${data.email}</strong>.</p>
     <p>Acesse sua conta e comece a organizar suas financas.</p>`,
  );

  const text = `Ola, ${data.displayName}!\n\nSua conta FinWise foi criada com sucesso usando o e-mail ${data.email}.\nAcesse sua conta e comece a organizar suas financas.`;

  return { subject, html, text };
};
