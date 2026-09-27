function chaveDeTeste(valor: string | undefined): string {
  if (!valor || !valor.startsWith('sk_test_')) {
    throw new Error('STRIPE_SECRET_KEY precisa ser uma chave de TESTE (sk_test_...). Chave de producao nunca.');
  }
  return valor;
}

export const config = {
  gatewayUrl: process.env.GATEWAY_URL ?? 'http://localhost:9000',
  adminApiUrl: process.env.ADMIN_API_URL ?? 'http://localhost:4001',
  adminEmail: process.env.ADMIN_EMAIL ?? 'admin@finwise.local',
  // Achado I4 (revisao final do pentest 2026-09-26): o fallback espelha o
  // e2e/.env.example, nao mais a senha publica padrao do seed (recusada
  // pelo admin-service em NODE_ENV=production).
  adminPassword: process.env.ADMIN_PASSWORD ?? 'E2e-Admin-Str0ng!2026',
  mailpitApiUrl: process.env.MAILPIT_API_URL ?? 'http://localhost:8025',
  emailDomain: process.env.E2E_EMAIL_DOMAIN ?? 'e2e.finwise.test',
  checkoutSuccessUrl: process.env.CHECKOUT_SUCCESS_URL ?? 'http://localhost:8080/settings?checkout=success',
  get stripeSecretKey(): string {
    return chaveDeTeste(process.env.STRIPE_SECRET_KEY);
  },
};
