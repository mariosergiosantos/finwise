import { escapeHtml } from './escape-html';
import { renderLayout } from './layout';
import type { EmailTemplate } from './types';

/** Aviso de seguranca enviado sempre que a senha de uma conta e alterada. */
export type PasswordChangedTemplateData = {
  displayName: string;
  /** Data/hora ISO 8601 da alteracao. */
  changedAt: string;
  product?: string;
};

function formatChangedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Sao_Paulo',
  }).format(date);
}

export const passwordChangedTemplate: EmailTemplate<PasswordChangedTemplateData> = (data) => {
  const product = data.product ?? 'FinWise';
  const subject = `Sua senha foi alterada - ${product}`;
  const when = formatChangedAt(data.changedAt);

  const html = renderLayout(
    subject,
    `<p>Ola, ${escapeHtml(data.displayName)}!</p>
     <p>A senha da sua conta ${escapeHtml(product)} foi alterada em <strong>${escapeHtml(when)}</strong> (horario de Brasilia).</p>
     <p>Se foi voce, nenhuma acao e necessaria.</p>
     <p><strong>Se nao foi voce</strong>, entre no sistema e altere sua senha imediatamente.
        Caso nao consiga entrar, use a opcao <strong>"Esqueci minha senha"</strong> na tela de login.</p>`,
  );

  const text = `Ola, ${data.displayName}!\n\n`
    + `A senha da sua conta ${product} foi alterada em ${when} (horario de Brasilia).\n`
    + 'Se foi voce, nenhuma acao e necessaria.\n\n'
    + 'Se nao foi voce, entre no sistema e altere sua senha imediatamente. '
    + 'Caso nao consiga entrar, use a opcao "Esqueci minha senha" na tela de login.';

  return { subject, html, text };
};
