import { escapeHtml } from './escape-html';
import { renderLayout } from './layout';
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
  const subject = `Seu codigo de recuperacao de senha - ${product}`;

  const html = renderLayout(
    subject,
    `<p>Ola, ${escapeHtml(data.displayName)}!</p>
     <p>Recebemos um pedido para redefinir a senha da sua conta ${escapeHtml(product)}. Use o codigo abaixo:</p>
     <p style="font-size:28px;font-weight:bold;letter-spacing:6px;text-align:center;margin:24px 0;">${escapeHtml(data.code)}</p>
     <p>Este codigo e valido por <strong>${data.expiresInMinutes} minutos</strong> e so pode ser usado uma vez.</p>
     <p>Se voce nao pediu a recuperacao de senha, ignore este e-mail. Sua senha atual continua valendo.</p>`,
  );

  const text = `Ola, ${data.displayName}!\n\n`
    + `Recebemos um pedido para redefinir a senha da sua conta ${product}.\n`
    + `Seu codigo: ${data.code}\n\n`
    + `Este codigo e valido por ${data.expiresInMinutes} minutos e so pode ser usado uma vez.\n`
    + 'Se voce nao pediu a recuperacao de senha, ignore este e-mail. Sua senha atual continua valendo.';

  return { subject, html, text };
};
