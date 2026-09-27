import { config } from './config';

// Preflight: falha cedo, com mensagens claras, em vez de deixar a suite
// inteira quebrar aos poucos com timeouts confusos.
export default async function globalSetup(): Promise<void> {
  await verificarBilling();
  await verificarMailpit();
  await verificarRateLimit();
}

async function verificarBilling(): Promise<void> {
  const url = `${config.gatewayUrl}/billing/config`;
  let resposta: Response;
  try {
    resposta = await fetch(url);
  } catch (erro) {
    throw new Error(
      `Nao foi possivel conectar em ${url}: ${(erro as Error).message}. O gateway (:9000) e o billing-service estao no ar?`,
    );
  }
  if (!resposta.ok) {
    throw new Error(
      `GET ${url} respondeu ${resposta.status}. Confira PAYMENTS_ENABLED e PAYMENT_PROVIDER no billing-service/.env e recrie o container do billing (--force-recreate).`,
    );
  }
  const corpo = (await resposta.json()) as { paymentsEnabled?: boolean; provider?: string };
  // Rodada sem Stripe: so as jornadas que nao passam pelo checkout (ver README).
  if (process.env.E2E_SEM_PAGAMENTO === '1') return;
  if (corpo.paymentsEnabled !== true || corpo.provider !== 'stripe') {
    throw new Error(
      `GET ${url} respondeu ${JSON.stringify(corpo)}, esperado { paymentsEnabled: true, provider: 'stripe' }. ` +
        'Confira PAYMENTS_ENABLED=true e PAYMENT_PROVIDER=stripe no billing-service/.env e recrie o container do billing (--force-recreate).',
    );
  }
}

async function verificarMailpit(): Promise<void> {
  const url = `${config.mailpitApiUrl}/api/v1/messages`;
  let resposta: Response;
  try {
    resposta = await fetch(url);
  } catch (erro) {
    throw new Error(
      `Nao foi possivel conectar em ${url}: ${(erro as Error).message}. O Mailpit esta no ar (docker/docker-compose.yml)?`,
    );
  }
  if (!resposta.ok) {
    throw new Error(`GET ${url} respondeu ${resposta.status}. Confira MAILPIT_API_URL e se o Mailpit esta no ar.`);
  }
}

async function verificarRateLimit(): Promise<void> {
  const url = `${config.gatewayUrl}/auth/login`;
  let resposta: Response;
  try {
    resposta = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'preflight@e2e.finwise.test', password: 'x' }),
    });
  } catch (erro) {
    throw new Error(
      `Nao foi possivel conectar em ${url}: ${(erro as Error).message}. O gateway (:9000) e o auth-service estao no ar?`,
    );
  }
  if (resposta.headers.get('x-ratelimit-limit') !== null) {
    throw new Error(
      "POST /auth/login trouxe o header 'x-ratelimit-limit': o rate limit do auth-service esta ligado. " +
        'Suba o auth-service com E2E_NODE_ENV=integration-test E RATE_LIMIT_DISABLED=true (as duas ' +
        'variaveis — desde o achado 13 do pentest 2026-09-26 o rate limit nao desliga mais sozinho ' +
        'com NODE_ENV=integration-test; veja o README, secao Pre-requisitos) e recrie o container ' +
        '(--force-recreate).',
    );
  }
}
