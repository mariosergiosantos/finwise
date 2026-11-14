/**
 * Canal de atendimento. O endereço vem de `VITE_SUPPORT_EMAIL` (configuração pública de build):
 * sem ele a tela de Ajuda não mostra o cartão de contato, em vez de inventar um e-mail que
 * ninguém lê.
 */
export function getSupportEmail(): string | null {
  const email = String(import.meta.env.VITE_SUPPORT_EMAIL ?? "").trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

/** Link `mailto:` com o assunto já preenchido (e o e-mail da conta, para o time achar a pessoa). */
export function buildSupportMailto(supportEmail: string, accountEmail?: string): string {
  const subject = encodeURIComponent("Ajuda com o FinWise");
  const body = accountEmail
    ? encodeURIComponent(`\n\n---\nConta: ${accountEmail}`)
    : "";
  return `mailto:${supportEmail}?subject=${subject}${body ? `&body=${body}` : ""}`;
}
