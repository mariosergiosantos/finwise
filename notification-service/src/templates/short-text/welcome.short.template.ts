import type { WelcomeTemplateData } from '../welcome.template';

export function welcomeShortTemplate(data: WelcomeTemplateData): { body: string } {
  return {
    body: `Bem-vindo(a) ao FinWise, ${data.displayName}! Sua conta foi criada com o e-mail ${data.email}.`,
  };
}
