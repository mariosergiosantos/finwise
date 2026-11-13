/**
 * Gera uma pre-visualizacao local dos e-mails em `tmp/email-preview/` (nada e enviado).
 * Uso: `npm run email:preview` (APP_PUBLIC_URL=http://localhost:8080 por padrao).
 */
process.env.NODE_ENV ??= 'development';
process.env.DATABASE_URL ??= 'postgresql://preview:preview@localhost:5432/preview';
process.env.INTERNAL_JWT_PRIVATE_KEY ??= '{}';
process.env.INTERNAL_JWT_PUBLIC_KEYS ??= '{}';
process.env.CORS_ORIGIN ??= '*';
process.env.SMTP_HOST ??= 'localhost';
process.env.SMTP_FROM ??= 'FinWise <no-reply@finwise.local>';
process.env.APP_PUBLIC_URL ??= 'http://localhost:8080';

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const OUT = join(__dirname, '..', 'tmp', 'email-preview');

const SAMPLES: Record<string, Record<string, unknown>> = {
  welcome: { displayName: 'Marina Costa', email: 'marina@exemplo.com' },
  'password-reset-code': { displayName: 'Marina Costa', code: '482910', expiresInMinutes: 30 },
  'password-changed': { displayName: 'Marina Costa', changedAt: '2026-11-13T15:30:00.000Z' },
  'budget-exceeded': { categoryName: 'Lazer', monthlyLimit: 500, actualSpent: 1245.9, month: 11, year: 2026 },
  'goal-reached': { goalName: 'Reserva de emergência', targetAmount: 30000 },
  'payment-confirmed': { amount: 29.9, currency: 'brl', periodEnd: '2026-12-13T00:00:00.000Z', hostedInvoiceUrl: 'https://invoice.stripe.com/i/exemplo' },
  'payment-failed': { eventId: 'evt_exemplo' },
  'plan-changed': { previousPlanName: 'Gratuito', newPlanName: 'Pro', effectiveDate: '2026-11-13T15:30:00.000Z', direction: 'upgrade' },
  'trial-started': { trialEndsAt: '2026-11-20T15:30:00.000Z', planName: 'Pro' },
  'family-invite': { ownerName: 'Carlos Costa' },
  'open-finance-reconnect': { institution: 'Nubank' },
};

async function main() {
  const { EMAIL_TEMPLATE_REGISTRY } = await import('../src/templates/registry');
  const { LOGO_CID, LOGO_PNG } = await import('../src/templates/email/logo-asset');
  // No navegador nao ha anexo cid:; troca por data URI so na previa.
  const logoDataUri = `data:image/png;base64,${LOGO_PNG.toString('base64')}`;
  mkdirSync(OUT, { recursive: true });

  const links: string[] = [];
  for (const [key, data] of Object.entries(SAMPLES)) {
    const { subject, html } = EMAIL_TEMPLATE_REGISTRY[key](data);
    writeFileSync(join(OUT, `${key}.html`), html.replace(`cid:${LOGO_CID}`, logoDataUri));
    links.push(`<li><a href="${key}.html">${key}</a> — ${subject.replace(/</g, '&lt;')}</li>`);
  }
  writeFileSync(join(OUT, 'index.html'), `<!doctype html><meta charset="utf-8"><title>E-mails FinWise</title><ul>${links.join('')}</ul>`);
  console.log(`${links.length} e-mails em ${OUT}`);
}

void main();
