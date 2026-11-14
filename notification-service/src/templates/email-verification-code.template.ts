import { note, paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

/**
 * E-mail com o codigo de confirmacao de e-mail (auth-service), enviado no cadastro e no reenvio.
 *
 * Mesmo trade-off de password-reset-code.template.ts: o `templateData` (com o codigo) fica em claro
 * na tabela `notifications`; o codigo e de uso unico, expira em 30 min e aceita no maximo 5
 * tentativas no servico emissor, que guarda apenas o hash.
 */
export type EmailVerificationCodeTemplateData = {
  displayName: string;
  code: string;
  expiresInMinutes: number;
  product?: string;
};

export const emailVerificationCodeTemplate: EmailTemplate<EmailVerificationCodeTemplateData> = (data) => {
  const product = data.product ?? 'FinWise';
  const subject = `Confirme seu e-mail - ${product}`;

  const { html, text } = renderEmail({
    preheader: `Use o código para confirmar seu e-mail. Vale por ${data.expiresInMinutes} minutos.`,
    title: 'Confirme seu e-mail',
    blocks: [
      paragraph(`Olá, ${data.displayName}!`),
      paragraph(`Para confirmar o e-mail da sua conta ${product}, digite o código abaixo no aplicativo:`),
    ],
    highlight: {
      label: 'Seu código',
      value: data.code,
      hint: `Válido por ${data.expiresInMinutes} minutos e de uso único.`,
      code: true,
    },
    closing: [note('Se você não criou uma conta no FinWise, ignore este e-mail.')],
    hidePreferences: true,
  });

  return { subject, html, text };
};
