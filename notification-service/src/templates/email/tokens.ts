/**
 * Cores dos e-mails, em hex (cliente de e-mail nao entende `hsl(var(--x))`).
 * Derivadas dos tokens do tema claro de `finwise-hub/src/index.css`; se o portal mudar
 * a marca, atualize aqui. Regra do sistema visual: `primary` e o unico acento (acao);
 * positive / negative / warning so carregam significado (entrou, saiu, alerta).
 */
export const EMAIL_COLORS = {
  background: '#f4f5f6', // --muted
  card: '#ffffff', // --card
  border: '#e3e6e8', // --border
  foreground: '#14181a', // --foreground
  mutedForeground: '#60686c', // --muted-foreground
  primary: '#0f5057', // --primary
  primaryForeground: '#ffffff', // --primary-foreground
  positive: '#1a7048', // --positive
  negative: '#bc2e24', // --negative
  warning: '#b06107', // --warning
} as const;

export type EmailTone = 'default' | 'positive' | 'negative' | 'warning';

export const TONE_COLOR: Record<EmailTone, string> = {
  default: EMAIL_COLORS.foreground,
  positive: EMAIL_COLORS.positive,
  negative: EMAIL_COLORS.negative,
  warning: EMAIL_COLORS.warning,
};

/** Webfont nao e confiavel em cliente de e-mail: fonte de sistema, como o portal faz de fallback. */
export const EMAIL_FONT_STACK = "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
