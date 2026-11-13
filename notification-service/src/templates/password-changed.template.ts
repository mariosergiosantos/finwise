import { formatDateTime } from './email/format';
import { note, paragraph, renderEmail } from './layout';
import type { EmailTemplate } from './types';

/** Aviso de seguranca enviado sempre que a senha de uma conta e alterada. */
export type PasswordChangedTemplateData = {
  displayName: string;
  /** Data/hora ISO 8601 da alteracao. */
  changedAt: string;
  product?: string;
};

export const passwordChangedTemplate: EmailTemplate<PasswordChangedTemplateData> = (data) => {
  const product = data.product ?? 'FinWise';
  const subject = `Sua senha foi alterada - ${product}`;
  const when = formatDateTime(data.changedAt);
  // O link "Esqueci minha senha" existe no portal; o admin tem URL propria e nao e coberto por APP_PUBLIC_URL.
  const isPortal = product === 'FinWise';

  const { html, text } = renderEmail({
    preheader: 'A senha da sua conta foi alterada. Se não foi você, aja agora.',
    title: 'Sua senha foi alterada',
    blocks: [
      paragraph(`Olá, ${data.displayName}!`),
      paragraph(`A senha da sua conta ${product} foi alterada (horário de Brasília).`),
    ],
    highlight: { label: 'Alterada em', value: when },
    closing: [
      paragraph('Se foi você, nenhuma ação é necessária.'),
      paragraph(
        { strong: 'Se não foi você' },
        ', entre no sistema e altere sua senha imediatamente. Caso não consiga entrar, use a opção ',
        { strong: '"Esqueci minha senha"' },
        ' na tela de login.',
      ),
      note('Por segurança, este aviso é enviado sempre que a senha muda.'),
    ],
    cta: isPortal ? { label: 'Redefinir minha senha', path: '/esqueci-senha' } : undefined,
    hidePreferences: true,
  });

  return { subject, html, text };
};
