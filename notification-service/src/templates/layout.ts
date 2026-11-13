import { escapeHtml } from './escape-html';
import { EMAIL_COLORS, EMAIL_FONT_STACK, TONE_COLOR, type EmailTone } from './email/tokens';
import { appLink } from './email/links';
import { LOGO_CID } from './email/logo-asset';

/**
 * Layout unico dos e-mails do FinWise, no mesmo sistema visual do portal: fundo neutro,
 * cartao branco com borda fina, um numero em destaque (como o `Stat hero` do app) e um
 * unico botao de acao na cor do acento. Sem faixa colorida, sem gradiente.
 *
 * Todo texto entra como dado (`string`) e e escapado aqui: o template nunca monta HTML
 * com dado do usuario. Cada bloco gera o HTML e o texto puro juntos, entao as duas
 * versoes do e-mail nao divergem.
 */

/** Trecho de texto: string comum ou `{ strong }` para negrito. Ambos sao escapados. */
export type Inline = string | { strong: string };

export type Block = { html: string; text: string };

export type EmailHighlight = {
  label: string;
  value: string;
  /** Texto de apoio abaixo do valor (ex.: "de R$ 500,00"). */
  hint?: string;
  tone?: EmailTone;
  /** Codigo digitado pelo usuario: espacamento maior entre os caracteres. */
  code?: boolean;
};

export type EmailCta = {
  label: string;
  /** Rota do portal (ex.: `/budgets`); vira link absoluto se `APP_PUBLIC_URL` existir. */
  path?: string;
  /** Link ja absoluto e validado (ex.: recibo). Tem precedencia sobre `path`. */
  url?: string | null;
  /** Instrucao em texto usada quando nao ha link (ex.: portal sem URL configurada). */
  fallback?: Inline[];
};

export type EmailContent = {
  /** Resumo que o cliente de e-mail mostra ao lado do assunto. */
  preheader: string;
  title: string;
  blocks: Block[];
  highlight?: EmailHighlight;
  /** Blocos depois do destaque (ex.: aviso de seguranca sob o codigo). */
  closing?: Block[];
  cta?: EmailCta;
  /** Oculta o link de preferencias (e-mails de seguranca nao sao opcionais). */
  hidePreferences?: boolean;
};

function inlineHtml(part: Inline): string {
  return typeof part === 'string' ? escapeHtml(part) : `<strong>${escapeHtml(part.strong)}</strong>`;
}

function inlineText(part: Inline): string {
  return typeof part === 'string' ? part : part.strong;
}

const PARAGRAPH_STYLE = `margin:0 0 16px;font-size:15px;line-height:1.6;color:${EMAIL_COLORS.foreground};`;

export function paragraph(...parts: Inline[]): Block {
  return {
    html: `<p style="${PARAGRAPH_STYLE}">${parts.map(inlineHtml).join('')}</p>`,
    text: parts.map(inlineText).join(''),
  };
}

/** Texto secundario (observacoes, avisos de seguranca). */
export function note(...parts: Inline[]): Block {
  return {
    html: `<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${EMAIL_COLORS.mutedForeground};">${parts.map(inlineHtml).join('')}</p>`,
    text: parts.map(inlineText).join(''),
  };
}

function renderHighlight(highlight: EmailHighlight): string {
  const color = TONE_COLOR[highlight.tone ?? 'default'];
  const size = highlight.code ? '32px' : '36px';
  const spacing = highlight.code ? 'letter-spacing:8px;' : 'letter-spacing:-0.5px;';
  const hint = highlight.hint
    ? `<div style="margin-top:6px;font-size:13px;color:${EMAIL_COLORS.mutedForeground};">${escapeHtml(highlight.hint)}</div>`
    : '';

  return `<tr>
    <td style="padding:4px 32px 24px;">
      <div style="border-top:1px solid ${EMAIL_COLORS.border};border-bottom:1px solid ${EMAIL_COLORS.border};padding:20px 0;">
        <div style="font-size:13px;color:${EMAIL_COLORS.mutedForeground};">${escapeHtml(highlight.label)}</div>
        <div style="margin-top:6px;font-size:${size};line-height:1.15;font-weight:600;${spacing}color:${color};font-variant-numeric:tabular-nums;">${escapeHtml(highlight.value)}</div>
        ${hint}
      </div>
    </td>
  </tr>`;
}

function renderCta(label: string, href: string): string {
  const safeHref = escapeHtml(href);
  return `<tr>
    <td style="padding:0 32px 24px;">
      <table role="presentation" cellpadding="0" cellspacing="0" style="border-collapse:separate;">
        <tr>
          <td style="border-radius:6px;background-color:${EMAIL_COLORS.primary};">
            <a href="${safeHref}" style="display:inline-block;padding:12px 22px;font-size:15px;font-weight:600;color:${EMAIL_COLORS.primaryForeground};text-decoration:none;border-radius:6px;">${escapeHtml(label)}</a>
          </td>
        </tr>
      </table>
      <p style="margin:12px 0 0;font-size:12px;line-height:1.5;color:${EMAIL_COLORS.mutedForeground};">Se o botão não funcionar, copie este endereço no navegador:<br><a href="${safeHref}" style="color:${EMAIL_COLORS.primary};word-break:break-all;">${safeHref}</a></p>
    </td>
  </tr>`;
}

export type RenderedContent = { html: string; text: string };

export function renderEmail(content: EmailContent): RenderedContent {
  const ctaHref = content.cta?.url ?? (content.cta?.path ? appLink(content.cta.path) : null);
  const fallback = !ctaHref && content.cta?.fallback ? paragraph(...content.cta.fallback) : null;

  const preferences = content.hidePreferences ? null : appLink('/settings?tab=notifications');
  const privacy = appLink('/privacidade');
  const footerLinks = [
    preferences ? `<a href="${escapeHtml(preferences)}" style="color:${EMAIL_COLORS.mutedForeground};">Preferências de notificação</a>` : null,
    privacy ? `<a href="${escapeHtml(privacy)}" style="color:${EMAIL_COLORS.mutedForeground};">Política de Privacidade</a>` : null,
  ].filter((link): link is string => link !== null);

  const closingHtml = (content.closing ?? []).map((block) => block.html).join('\n');
  const bodyHtml = [...content.blocks, ...(fallback ? [fallback] : [])].map((block) => block.html).join('\n');

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>${escapeHtml(content.title)}</title>
  </head>
  <body style="margin:0;padding:0;background-color:${EMAIL_COLORS.background};font-family:${EMAIL_FONT_STACK};">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(content.preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:${EMAIL_COLORS.background};padding:32px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="width:100%;max-width:560px;background-color:${EMAIL_COLORS.card};border:1px solid ${EMAIL_COLORS.border};border-radius:8px;">
            <tr>
              <td style="padding:28px 32px 8px;">
                <table role="presentation" cellpadding="0" cellspacing="0">
                  <tr>
                    <td style="padding-right:10px;line-height:0;">
                      <img src="cid:${LOGO_CID}" width="36" height="36" alt="" style="display:block;border:0;border-radius:8px;">
                    </td>
                    <td style="font-size:20px;font-weight:600;letter-spacing:-0.3px;color:${EMAIL_COLORS.foreground};">FinWise</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px 8px;">
                <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:600;letter-spacing:-0.3px;color:${EMAIL_COLORS.foreground};">${escapeHtml(content.title)}</h1>
                ${bodyHtml}
              </td>
            </tr>
            ${content.highlight ? renderHighlight(content.highlight) : ''}
            ${closingHtml ? `<tr><td style="padding:0 32px 8px;">${closingHtml}</td></tr>` : ''}
            ${content.cta && ctaHref ? renderCta(content.cta.label, ctaHref) : ''}
            <tr>
              <td style="padding:20px 32px 28px;border-top:1px solid ${EMAIL_COLORS.border};font-size:12px;line-height:1.6;color:${EMAIL_COLORS.mutedForeground};">
                Você recebe este e-mail porque tem uma conta no FinWise. Esta é uma mensagem automática; não responda.${footerLinks.length ? `<br>${footerLinks.join(' &middot; ')}` : ''}
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const textParts: string[] = [content.title, ...content.blocks.map((block) => block.text)];
  if (content.highlight) {
    const { label, value, hint } = content.highlight;
    textParts.push(`${label}: ${value}${hint ? ` (${hint})` : ''}`);
  }
  textParts.push(...(content.closing ?? []).map((block) => block.text));
  if (fallback) textParts.push(fallback.text);
  if (content.cta && ctaHref) textParts.push(`${content.cta.label}: ${ctaHref}`);
  textParts.push(
    'Você recebe este e-mail porque tem uma conta no FinWise. Esta é uma mensagem automática; não responda.'
      + (preferences ? `\nPreferências de notificação: ${preferences}` : '')
      + (privacy ? `\nPolítica de Privacidade: ${privacy}` : ''),
  );

  return { html, text: textParts.join('\n\n') };
}
