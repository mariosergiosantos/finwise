import { note, paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

/**
 * E-mail com o codigo de recuperacao de senha (auth-service e admin-service).
 *
 * Trade-off aceito: o `templateData` (com o codigo) fica gravado em claro na tabela
 * `notifications` deste servico. O codigo e de uso unico, expira em 30 min e aceita
 * no maximo 5 tentativas no servico emissor, que guarda apenas o hash.
 */
export type PasswordResetCodeTemplateData = {
  displayName: string;
  code: string;
  expiresInMinutes: number;
  product?: string;
};

export const passwordResetCodeTemplate: EmailTemplate<PasswordResetCodeTemplateData> = (data) => {
  const product = data.product ?? 'FinWise';
  const subject = `Seu código de recuperação de senha - ${product}`;

  const { html, text } = renderEmail({
    preheader: `Use o código para redefinir sua senha. Vale por ${data.expiresInMinutes} minutos.`,
    title: 'Código de recuperação de senha',
    blocks: [
      paragraph(`Olá, ${data.displayName}!`),
      paragraph(`Recebemos um pedido para redefinir a senha da sua conta ${product}. Use o código abaixo:`),
    ],
    highlight: {
      label: 'Seu código',
      value: data.code,
      hint: `Válido por ${data.expiresInMinutes} minutos e de uso único.`,
      code: true,
    },
    closing: [note('Se você não pediu a recuperação de senha, ignore este e-mail. Sua senha atual continua valendo.')],
    hidePreferences: true,
  });

  return { subject, html, text };
};
