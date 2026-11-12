#!/usr/bin/env node
// Registra na Pluggy o webhook de Open Finance do core-finance-service.
//
// Uso:
//   PLUGGY_CLIENT_ID=... PLUGGY_CLIENT_SECRET=... PLUGGY_WEBHOOK_SECRET=... \
//     node scripts/pluggy-register-webhook.mjs https://app.exemplo.com/api/open-finance/webhooks/pluggy
//
// O webhook precisa ser criado pela API, e nao por `webhookUrl` no connect token, porque
// so assim a Pluggy envia o segredo no header. A URL deve ser HTTPS publica na porta 443;
// em desenvolvimento use um tunel apontando para o gateway (:9000).
//
// Roda de novo com segurança: se ja existir webhook para a URL, atualiza o segredo em vez
// de duplicar. Depois de rotacionar, mantenha o segredo antigo em
// PLUGGY_WEBHOOK_SECRET_PREVIOUS ate terminar a troca: 401 nunca e reentregue.

const BASE_URL = process.env.PLUGGY_BASE_URL ?? 'https://api.pluggy.ai';
const SECRET_HEADER = 'x-pluggy-webhook-secret';

const { PLUGGY_CLIENT_ID: clientId, PLUGGY_CLIENT_SECRET: clientSecret, PLUGGY_WEBHOOK_SECRET: webhookSecret } = process.env;
const url = process.argv[2];

if (!clientId || !clientSecret || !webhookSecret || !url) {
  console.error('Defina PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_WEBHOOK_SECRET e informe a URL do webhook.');
  process.exit(1);
}

async function request(path, { apiKey, method = 'GET', body } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(apiKey ? { 'X-API-KEY': apiKey } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`${method} ${path} respondeu ${response.status}`);
  }

  return response.json();
}

const { apiKey } = await request('/auth', { method: 'POST', body: { clientId, clientSecret } });
const { results } = await request('/webhooks', { apiKey });
const existing = results.find((webhook) => webhook.url === url && webhook.event === 'all');
const payload = { url, event: 'all', headers: { [SECRET_HEADER]: webhookSecret } };

const webhook = existing
  ? await request(`/webhooks/${existing.id}`, { apiKey, method: 'PATCH', body: payload })
  : await request('/webhooks', { apiKey, method: 'POST', body: payload });

console.log(`Webhook ${existing ? 'atualizado' : 'criado'}: ${webhook.id} -> ${url}`);
