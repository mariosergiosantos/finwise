# E2E Funcional do FinWise — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar o pacote `e2e/` com testes funcionais de ponta a ponta que exercitam os serviços reais (sem mocks) pelas jornadas de conta, LGPD, limites do plano FREE, pagamento no Stripe sandbox, variações de billing, plano Família, importação com IA e patrimônio.

**Architecture:** Pacote TypeScript standalone (o monorepo não usa npm workspaces) com **Playwright Test** como única ferramenta. Cada usuário tem seu próprio `APIRequestContext` (cookie `refresh_token` isolado), apontando para o gateway `:9000`. O browser só é usado para preencher o Checkout hospedado do Stripe. Há **uma jornada por arquivo**, cada `test()` cria seus próprios usuários, e nenhum teste depende de outro.

**Tech Stack:** TypeScript, `@playwright/test` (runner, HTTP, browser e `expect.poll`), `dotenv`, `fetch` nativo do Node 22 (Stripe API, admin-service e Mailpit).

**Spec:** `C:\Users\mario\.claude\plans\vamos-pensar-no-escopo-typed-clover.md` (escopo inicial), ampliado pelas decisões da seção "Decisões" abaixo (2026-09-24).

**Sobre TDD aqui:** o código sob teste é o sistema inteiro rodando, não lógica deste pacote. O ciclo de cada tarefa é: escrever o spec → rodar contra o stack local → conferir que o resultado bate com a coluna "Resultado esperado" (verde, ou vermelho pelo bug listado) → commit. **Um teste vermelho por bug listado na tabela é o resultado correto**, não algo a "consertar" no teste.

## Decisões (confirmadas com o usuário)

1. Os testes chamam a API pelo gateway. O browser só aparece no Checkout hospedado do Stripe.
2. O pagamento usa o **Stripe sandbox real**, sem simular webhook.
3. O E2E **cobra o comportamento correto**. Onde há bug, o teste fica vermelho, e as correções vão para um plano separado.
4. A chave `sk_test_` do Stripe também fica no `.env` do E2E. Ela serve para conferir e encerrar assinaturas pela API do Stripe.
5. As jornadas que não são de pagamento viram PRO pelo **trial de 7 dias**. Enquanto o bug 2 existir, o helper usa um contorno marcado no código.
6. Investimentos e financiamentos são **exclusivos do PRO**.
7. O admin-hub fica de fora. O admin-service só é usado para criar cupons.

## Global Constraints

- Node >= 22.13.0 (mesmo mínimo dos serviços).
- Nenhuma chave de produção: o código recusa `STRIPE_SECRET_KEY` que não comece com `sk_test_`.
- Todos os serviços que aceitam o valor rodam com `NODE_ENV=integration-test` durante o E2E. É o único jeito de desligar os limites de requisição (3 cadastros por hora e 5 logins a cada 10 min, por IP). Esse modo não desliga os workers de eventos.
  - O `admin-service` fica fora: lá só `test` desliga o limite, e esse valor também desliga o Redis.
  - O `wealth-service` também fica fora: não aceita o valor e não tem limite em nenhuma rota.
- `workers: 1`. Stripe, Mailpit e o login do admin são compartilhados, então a execução é sequencial.
- Usuários são efêmeros: `e2e+<timestamp>-<aleatório>@e2e.finwise.test`. O seed do auth-service nunca é reaproveitado.
- Sem CI nesta etapa: execução manual e local.

## Bugs suspeitos: testes que devem nascer vermelhos

Levantados lendo o código. Nenhum foi confirmado rodando; o E2E é a confirmação.

| # | Suspeita | Onde o E2E cobra | Resultado esperado hoje |
|---|---|---|---|
| 1 | `invoice.paid` e `invoice.payment_failed` são ignorados no Stripe real, porque o `userId` é lido de `invoice.metadata` e o Stripe não copia a metadata da assinatura para a fatura (`billing-service/src/lib/payments/stripe.provider.ts:124-153`) | `pagamento.spec.ts` (passo "fatura e e-mail"), `billing-variacoes.spec.ts` ("cobrança recorrente recusada") | vermelho: sem fatura e sem e-mail. Na jornada principal é asserção *soft*, então a jornada continua. |
| 2 | O cadastro não cria `UserSubscription`, e `POST /subscriptions/trial` responde 409 "Assinatura não encontrada." (`billing.service.ts:155-157`) | `billing-variacoes.spec.ts` ("trial direto") | vermelho |
| 3 | `GET /subscriptions/me` com status `PAST_DUE` quebra, porque o schema aceita só `ACTIVE` e `TRIAL` (`billing.schema.ts:35`) | "cobrança recorrente recusada" | vermelho (depende do bug 1 para chegar a `PAST_DUE`) |
| 4 | `PUT /subscriptions/me/plan {FREE}` não cancela a assinatura no Stripe (`billing.service.ts:202-270`) | "voltar para FREE encerra a cobrança" | vermelho |
| 5 | `POST /transactions/upload` grava toda transação como receita (`transaction.service.ts:511-515`) | `importacao-ia.spec.ts` ("upload direto") | vermelho |
| 6 | O wealth-service não aplica o gate do plano PRO | `patrimonio.spec.ts` ("FREE não acessa") | vermelho |
| 7 | `/ai-insights/generate` lê o plano do JWT e continua em 402 logo após o upgrade | `importacao-ia.spec.ts` ("insights logo após o upgrade") | vermelho |
| 8 | A exportação LGPD não inclui dados do core-finance, wealth e ai (lacuna já registrada) | `lgpd.spec.ts` ("exportação inclui dados financeiros") | vermelho |

Quando um desses testes ficar verde sem ninguém ter mexido no bug, **investigue antes de comemorar**. Pode ser o teste que não está verificando o que deveria.

## Review Focus

- **Propagação de plano por cache e evento.** O core-finance guarda as features do plano por 300 s no Redis e só invalida ao receber `billing.plan_updated`.
  - Toda asserção logo após uma mudança de plano usa `expect.poll` com 30 s.
  - Uma leitura única falharia por corrida.
  - Esperar 5 minutos esconderia uma invalidação quebrada.
  - Cobertura: Tarefas 5, 7 e 8.
- **Cookies entre usuários.** O refresh token é cookie. Se dois usuários dividirem o mesmo `APIRequestContext`, um sobrescreve o outro sem erro.
  - O fixture `novaSessao` cria um contexto por usuário (Tarefa 2).
  - A jornada Família, com 3 usuários, é a que pega isso (Tarefa 7).
- **Mailpit acumula e-mails de execuções anteriores.** A busca sempre filtra pelo destinatário único da execução, nunca só pelo assunto (Tarefa 5).
- **Comportamento do Stripe fora do nosso controle:**
  - seletores da página hospedada (Tarefa 5);
  - redirecionamento de sucesso para `localhost:8080`, que pode não estar no ar. O teste espera a *requisição* de navegação, não a carga da página (Tarefa 5);
  - o fluxo `pm_card_chargeCustomerFail` + `billing_cycle_anchor=now` para forçar uma cobrança recusada (Tarefa 6).
  - Se algum desses falhar por mudança do Stripe, o erro está no helper, não no sistema.
- **Chave de produção por engano.** `config.stripeSecretKey` lança erro se a chave não for `sk_test_`, antes de qualquer chamada (Tarefa 2).

---

## Estrutura de arquivos

```text
e2e/
  package.json, tsconfig.json, playwright.config.ts, .env.example, README.md
  src/
    config.ts                 # env + trava de chave sk_test_
    lib/
      http.ts                 # esperarStatus, lerJson
      sessao.ts               # Sessao, registrar, api.*, renovarToken, refreshTokenAtual
      test.ts                 # test.extend com o fixture novaSessao
      mailpit.ts              # assuntosRecebidos
      planos.ts               # lerAssinatura, esperarPlano, ativarTrialPro
      stripe-checkout.ts      # preencherCheckout, pagarCheckout
      stripe-api.ts           # assinaturaDoCliente, cancelarAgora, forcarCobrancaRecusada
      admin.ts                # criarCupom
      core-finance.ts         # arvoreCategorias, categoriaComSubcategoria, hoje
    fixtures/arquivos.ts      # CSV de extrato, PNG 1x1, arquivo de texto
    tests/
      conta.spec.ts
      lgpd.spec.ts
      limites-free.spec.ts
      pagamento.spec.ts
      billing-variacoes.spec.ts
      familia.spec.ts
      importacao-ia.spec.ts
      patrimonio.spec.ts
```

| Tarefa | Entrega |
|---|---|
| 1 | Scaffold, gitignore e exclusão do ESLint da raiz |
| 2 | Base (config, http, sessão, fixture) + `conta.spec.ts` |
| 3 | `lgpd.spec.ts` |
| 4 | Helpers de core-finance, arquivos de teste e `limites-free.spec.ts` |
| 5 | Mailpit, planos, Stripe e `pagamento.spec.ts` |
| 6 | Admin (cupom) e `billing-variacoes.spec.ts` |
| 7 | `familia.spec.ts` |
| 8 | Helper de trial e `importacao-ia.spec.ts` |
| 9 | `patrimonio.spec.ts` |
| 10 | README |

---

### Tarefa 1: Scaffold do pacote

**Files:**
- Create: `e2e/package.json`, `e2e/tsconfig.json`, `e2e/playwright.config.ts`, `e2e/.env.example`
- Modify: `.gitignore` (raiz), `eslint.config.mjs` (raiz)

**Interfaces:** Produz o comando `npm test` em `e2e/`, que roda `src/tests/**/*.spec.ts`.

- [ ] **Step 1: Criar `e2e/package.json`**

```json
{
  "name": "financas-e2e",
  "version": "1.0.0",
  "private": true,
  "type": "commonjs",
  "engines": { "node": ">=22.13.0" },
  "scripts": {
    "test": "playwright test",
    "test:headed": "playwright test --headed",
    "report": "playwright show-report",
    "typecheck": "tsc --noEmit"
  }
}
```

- [ ] **Step 2: Instalar as dependências (versões atuais, sem fixar à mão)**

Run: `cd e2e; npm install -D @playwright/test dotenv typescript @types/node; npx playwright install chromium`
Expected: `devDependencies` preenchido no `package.json` e Chromium instalado.

- [ ] **Step 3: Criar `e2e/tsconfig.json`**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "CommonJS",
    "moduleResolution": "node",
    "lib": ["ES2022"],
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "forceConsistentCasingInFileNames": true,
    "noEmit": true,
    "types": ["node"],
    "ignoreDeprecations": "6.0"
  },
  "include": ["src/**/*", "playwright.config.ts"]
}
```

- [ ] **Step 4: Criar `e2e/playwright.config.ts`**

```ts
import 'dotenv/config';
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './src/tests',
  timeout: 180_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
```

- [ ] **Step 5: Criar `e2e/.env.example`**

```env
# Gateway Nginx de dev (docker/docker-compose.yml)
GATEWAY_URL=http://localhost:9000

# admin-service em dev roda na 4001 e NAO passa pelo gateway
ADMIN_API_URL=http://localhost:4001
ADMIN_EMAIL=admin@finwise.local
ADMIN_PASSWORD=Admin@123456

# API do Mailpit (mesma porta da UI no compose de dev)
MAILPIT_API_URL=http://localhost:8025

E2E_EMAIL_DOMAIN=e2e.finwise.test

# Mesmo valor de PAYMENT_SUCCESS_URL do billing-service
CHECKOUT_SUCCESS_URL=http://localhost:8080/settings?checkout=success

# Chave secreta de TESTE do Stripe (a mesma do billing-service). Nunca sk_live_.
STRIPE_SECRET_KEY=sk_test_...
```

- [ ] **Step 6: Ignorar artefatos do Playwright no `.gitignore` da raiz**

Adicionar ao final:

```gitignore
# ── Playwright (e2e/) ───────────────────────────────────────────────────────
e2e/test-results/
e2e/playwright-report/
e2e/blob-report/
```

- [ ] **Step 7: Excluir `e2e/**` do ESLint da raiz**

Em `eslint.config.mjs`, acrescentar `'e2e/**'` ao array `ignores`, onde já estão `finwise-hub/**` e `admin-hub/**`. O ESLint da raiz foi feito para os 7 backends.

Run: `npx eslint e2e`
Expected: nenhum arquivo processado, ou o aviso de que todos os arquivos estão ignorados.

- [ ] **Step 8: Conferir que o pacote compila vazio**

Run: `cd e2e; npx playwright test --list`
Expected: `Total: 0 tests in 0 files`, sem erro.

- [ ] **Step 9: Commit**

```bash
git add e2e/package.json e2e/package-lock.json e2e/tsconfig.json e2e/playwright.config.ts e2e/.env.example .gitignore eslint.config.mjs
git commit -m "chore(e2e): scaffold do pacote de testes E2E"
```

---

### Tarefa 2: Base (config, HTTP, sessão) e jornada de conta

**Files:**
- Create: `e2e/src/config.ts`, `e2e/src/lib/http.ts`, `e2e/src/lib/sessao.ts`, `e2e/src/lib/test.ts`, `e2e/src/fixtures/arquivos.ts`, `e2e/src/tests/conta.spec.ts`

**Interfaces (Produces):**
- `config` com os campos `gatewayUrl`, `adminApiUrl`, `adminEmail`, `adminPassword`, `mailpitApiUrl`, `emailDomain` e `checkoutSuccessUrl`. O getter `stripeSecretKey` lança erro se a chave não for de teste.
- `esperarStatus(resposta, status): Promise<void>` e `lerJson<T>(resposta, status): Promise<T>`.
- `interface Sessao { request; email; senha; userId; token }`.
- `registrar(request): Promise<Sessao>`.
- `api.get(s, path, params?)`, `api.post(s, path, data?)`, `api.put(s, path, data?)`, `api.delete(s, path)` e `api.upload(s, path, arquivo)`. Todos retornam `APIResponse` e injetam o Bearer.
- `renovarToken(s): Promise<void>`, que atualiza `s.token`.
- `refreshTokenAtual(s): Promise<string | undefined>`.
- `test` e `expect` de `lib/test.ts`, com o fixture `novaSessao: () => Promise<Sessao>`.
- `Arquivo` e as constantes `CSV_EXTRATO`, `PNG_1X1` e `TEXTO_PLANO`.

- [ ] **Step 1: Criar `e2e/src/config.ts`**

```ts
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
  adminPassword: process.env.ADMIN_PASSWORD ?? 'Admin@123456',
  mailpitApiUrl: process.env.MAILPIT_API_URL ?? 'http://localhost:8025',
  emailDomain: process.env.E2E_EMAIL_DOMAIN ?? 'e2e.finwise.test',
  checkoutSuccessUrl: process.env.CHECKOUT_SUCCESS_URL ?? 'http://localhost:8080/settings?checkout=success',
  get stripeSecretKey(): string {
    return chaveDeTeste(process.env.STRIPE_SECRET_KEY);
  },
};
```

- [ ] **Step 2: Criar `e2e/src/lib/http.ts`**

```ts
import { APIResponse, expect } from '@playwright/test';

export async function esperarStatus(resposta: APIResponse, status: number): Promise<void> {
  expect(resposta.status(), `${resposta.url()} respondeu ${resposta.status()}: ${await resposta.text()}`).toBe(status);
}

export async function lerJson<T>(resposta: APIResponse, status: number): Promise<T> {
  await esperarStatus(resposta, status);
  return (await resposta.json()) as T;
}
```

- [ ] **Step 3: Criar `e2e/src/lib/sessao.ts`**

```ts
import { APIRequestContext } from '@playwright/test';
import { config } from '../config';
import { Arquivo } from '../fixtures/arquivos';
import { lerJson } from './http';

export interface Sessao {
  request: APIRequestContext;
  email: string;
  senha: string;
  userId: string;
  token: string;
}

function novoEmail(): string {
  const unico = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  return `e2e+${unico}@${config.emailDomain}`;
}

export async function registrar(request: APIRequestContext): Promise<Sessao> {
  const email = novoEmail();
  const senha = 'SenhaForte!123';
  const corpo = await lerJson<{ userId: string; token: string }>(
    await request.post('/auth/register', {
      data: { email, password: senha, termsAcceptedAt: new Date().toISOString() },
    }),
    201,
  );
  return { request, email, senha, userId: corpo.userId, token: corpo.token };
}

type Parametros = Record<string, string | number | boolean>;

function bearer(s: Sessao) {
  return { Authorization: `Bearer ${s.token}` };
}

export const api = {
  get: (s: Sessao, path: string, params?: Parametros) => s.request.get(path, { headers: bearer(s), params }),
  post: (s: Sessao, path: string, data: unknown = {}) => s.request.post(path, { headers: bearer(s), data }),
  put: (s: Sessao, path: string, data: unknown = {}) => s.request.put(path, { headers: bearer(s), data }),
  delete: (s: Sessao, path: string) => s.request.delete(path, { headers: bearer(s) }),
  upload: (s: Sessao, path: string, arquivo: Arquivo) =>
    s.request.post(path, { headers: bearer(s), multipart: { file: arquivo } }),
};

export async function renovarToken(s: Sessao): Promise<void> {
  const corpo = await lerJson<{ token: string }>(await s.request.post('/auth/refresh'), 200);
  s.token = corpo.token;
}

export async function refreshTokenAtual(s: Sessao): Promise<string | undefined> {
  const estado = await s.request.storageState();
  return estado.cookies.find((cookie) => cookie.name === 'refresh_token')?.value;
}
```

- [ ] **Step 4: Criar `e2e/src/lib/test.ts`**

```ts
import { APIRequestContext, test as base } from '@playwright/test';
import { config } from '../config';
import { registrar, Sessao } from './sessao';

// Um APIRequestContext por usuario: o refresh token e cookie, e dividir o
// contexto faria um usuario sobrescrever a sessao do outro sem erro.
export const test = base.extend<{ novaSessao: () => Promise<Sessao> }>({
  novaSessao: async ({ playwright }, use) => {
    const contextos: APIRequestContext[] = [];
    await use(async () => {
      const request = await playwright.request.newContext({ baseURL: config.gatewayUrl });
      contextos.push(request);
      return registrar(request);
    });
    for (const contexto of contextos) await contexto.dispose();
  },
});

export { expect } from '@playwright/test';
```

- [ ] **Step 5: Criar `e2e/src/fixtures/arquivos.ts`**

```ts
export interface Arquivo {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

// Formato aceito por invoice.parser.service.ts: separador ';', data DD/MM/YYYY,
// valor positivo = despesa.
export const CSV_EXTRATO: Arquivo = {
  name: 'extrato-e2e.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from('data;descricao;valor\n10/09/2026;Padaria Pao Quente;12,50\n11/09/2026;Posto Shell;150,00\n', 'utf-8'),
};

export const PNG_1X1: Arquivo = {
  name: 'avatar.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  ),
};

export const TEXTO_PLANO: Arquivo = {
  name: 'nao-e-imagem.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('isto nao e uma imagem', 'utf-8'),
};
```

- [ ] **Step 6: Criar `e2e/src/tests/conta.spec.ts`**

```ts
import { config } from '../config';
import { PNG_1X1, TEXTO_PLANO } from '../fixtures/arquivos';
import { esperarStatus, lerJson } from '../lib/http';
import { api, refreshTokenAtual, renovarToken } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface Me {
  email: string;
  profile: { displayName: string; avatarUrl: string | null } | null;
  onboarding: { completedSteps: string[]; completedAt: string | null; dismissedAt: string | null };
}

test('login, renovacao de sessao e logout', async ({ novaSessao, playwright }) => {
  const s = await novaSessao();

  await test.step('login com a senha do cadastro', async () => {
    const corpo = await lerJson<{ token: string }>(
      await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }),
      200,
    );
    s.token = corpo.token;
  });

  await test.step('senha errada e recusada', async () => {
    const resposta = await s.request.post('/auth/login', { data: { email: s.email, password: 'errada123' } });
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Invalid credentials.' });
  });

  let refreshAntigo: string | undefined;
  await test.step('renovar troca o refresh token', async () => {
    refreshAntigo = await refreshTokenAtual(s);
    expect(refreshAntigo, 'login deveria deixar o cookie refresh_token').toBeTruthy();
    await renovarToken(s);
    expect(await refreshTokenAtual(s)).not.toBe(refreshAntigo);
  });

  await test.step('refresh token ja trocado nao funciona mais', async () => {
    const outro = await playwright.request.newContext({
      baseURL: config.gatewayUrl,
      extraHTTPHeaders: { Cookie: `refresh_token=${refreshAntigo}` },
    });
    await esperarStatus(await outro.post('/auth/refresh'), 401);
    await outro.dispose();
  });

  await test.step('logout impede nova renovacao', async () => {
    await esperarStatus(await s.request.post('/auth/logout'), 204);
    await esperarStatus(await s.request.post('/auth/refresh'), 401);
  });
});

test('perfil e troca de senha', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('altera o nome de exibicao', async () => {
    await esperarStatus(await api.put(s, '/auth/me', { displayName: 'Pessoa E2E' }), 200);
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect(me.profile?.displayName).toBe('Pessoa E2E');
  });

  await test.step('troca de senha exige a senha atual', async () => {
    const resposta = await api.put(s, '/auth/password', { currentPassword: 'errada123', newPassword: 'NovaSenha!456' });
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Senha atual incorreta.' });
  });

  await test.step('troca de senha vale no proximo login', async () => {
    await esperarStatus(await api.put(s, '/auth/password', { currentPassword: s.senha, newPassword: 'NovaSenha!456' }), 204);
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }), 400);
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: 'NovaSenha!456' } }), 200);
  });
});

test('avatar', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('aceita PNG e grava no perfil', async () => {
    const corpo = await lerJson<{ avatarUrl: string }>(await api.upload(s, '/auth/avatar', PNG_1X1), 200);
    expect(corpo.avatarUrl).toMatch(/^data:image\/png;base64,/);
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect(me.profile?.avatarUrl).toBe(corpo.avatarUrl);
  });

  await test.step('recusa arquivo que nao e imagem', async () => {
    const resposta = await api.upload(s, '/auth/avatar', TEXTO_PLANO);
    expect(resposta.status()).toBe(400);
    expect(await resposta.json()).toEqual({ message: 'Tipo de arquivo nao suportado. Use JPEG, PNG, GIF ou WebP.' });
  });
});

test('onboarding guiado', async ({ novaSessao }) => {
  const s = await novaSessao();
  const passos = ['account', 'categories', 'transaction', 'budget'];

  await test.step('passo inexistente e recusado', async () => {
    await esperarStatus(await api.post(s, '/auth/onboarding/steps/passo-inventado'), 400);
  });

  await test.step('concluir os 4 passos marca o onboarding como completo', async () => {
    for (const passo of passos) {
      await esperarStatus(await api.post(s, `/auth/onboarding/steps/${passo}`), 200);
    }
    const me = await lerJson<Me>(await api.get(s, '/auth/me'), 200);
    expect([...me.onboarding.completedSteps].sort()).toEqual([...passos].sort());
    expect(me.onboarding.completedAt).not.toBeNull();
  });

  await test.step('dispensar grava a data', async () => {
    const estado = await lerJson<Me['onboarding']>(await api.post(s, '/auth/onboarding/dismiss'), 200);
    expect(estado.dismissedAt).not.toBeNull();
  });
});

test('consentimentos de privacidade', async ({ novaSessao }) => {
  const s = await novaSessao();

  await test.step('usuario novo comeca sem consentimentos', async () => {
    const consentimentos = await lerJson<Record<string, unknown>>(await api.get(s, '/me/consents'), 200);
    expect(consentimentos).toMatchObject({
      cookiesFunctional: false,
      cookiesAnalytics: false,
      marketingEmails: false,
      aiProcessing: false,
    });
  });

  await test.step('liga o processamento por IA', async () => {
    const atualizado = await lerJson<{ aiProcessing: boolean; updatedAt: string }>(
      await api.post(s, '/me/consents', { aiProcessing: true }),
      200,
    );
    expect(atualizado.aiProcessing).toBe(true);
    expect(atualizado.updatedAt).toBeTruthy();
    const lido = await lerJson<{ aiProcessing: boolean }>(await api.get(s, '/me/consents'), 200);
    expect(lido.aiProcessing).toBe(true);
  });
});
```

- [ ] **Step 7: Rodar**

Pré-requisito: stack de pé conforme a seção "Pré-requisitos" do README (Tarefa 10). Para esta tarefa bastam o `auth-service` e o `billing-service` com `NODE_ENV=integration-test`, mais a infra do `docker/docker-compose.yml`.

Run: `cd e2e; npx playwright test conta; npm run typecheck`
Expected: 5 testes verdes e typecheck sem erro.
- Se aparecer 429, o serviço não está com `NODE_ENV=integration-test`.
- Se o refresh após o login vier 401, o cookie não está voltando. Confira se o `auth-service` não está com `NODE_ENV=production` (cookie `Secure` em HTTP).

- [ ] **Step 8: Commit**

```bash
git add e2e/src
git commit -m "test(e2e): base de sessao e jornada de conta"
```

---

### Tarefa 3: Jornada LGPD

**Files:**
- Create: `e2e/src/tests/lgpd.spec.ts`

**Interfaces:** Consome `api`, `lerJson`, `esperarStatus` e `novaSessao` (Tarefa 2).

- [ ] **Step 1: Criar `e2e/src/tests/lgpd.spec.ts`**

```ts
import { gunzipSync } from 'node:zlib';
import { esperarStatus, lerJson } from '../lib/http';
import { api, Sessao } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface PedidoExportacao {
  id: string;
  status: 'pending' | 'processing' | 'ready' | 'failed';
}

async function exportarEBaixar(s: Sessao): Promise<Record<string, unknown>> {
  const pedido = await lerJson<PedidoExportacao>(await api.post(s, '/me/export'), 201);
  expect(pedido.status).toBe('pending');

  await expect
    .poll(
      async () => {
        const pedidos = await lerJson<PedidoExportacao[]>(await api.get(s, '/me/export/requests'), 200);
        return pedidos.find((p) => p.id === pedido.id)?.status;
      },
      { timeout: 30_000, message: 'exportacao nao ficou pronta' },
    )
    .toBe('ready');

  const arquivo = await api.get(s, `/me/export/download/${pedido.id}`);
  await esperarStatus(arquivo, 200);
  expect(arquivo.headers()['content-type']).toContain('application/gzip');
  return JSON.parse(gunzipSync(await arquivo.body()).toString('utf-8'));
}

test('exportacao de dados pessoais', async ({ novaSessao }) => {
  const s = await novaSessao();

  const dados = await test.step('pede, espera e baixa a exportacao', () => exportarEBaixar(s));

  await test.step('o arquivo traz perfil e plano', async () => {
    expect(dados).toHaveProperty('exportedAt');
    expect(dados).toHaveProperty('auth.profile');
    expect(dados).toHaveProperty('billingSnapshot.currentPlan.effectivePlanType', 'FREE');
  });

  await test.step('segundo pedido no mesmo dia e recusado', async () => {
    await esperarStatus(await api.post(s, '/me/export'), 429);
  });
});

test('exportacao inclui dados financeiros (bug 8: lacuna LGPD)', async ({ novaSessao }) => {
  const s = await novaSessao();
  await esperarStatus(await api.post(s, '/accounts', { name: 'Conta LGPD E2E' }), 201);

  const dados = await exportarEBaixar(s);

  expect(JSON.stringify(dados), 'exportacao LGPD precisa trazer os dados do core-finance').toContain('Conta LGPD E2E');
});

test('exclusao de conta', async ({ novaSessao }) => {
  const s = await novaSessao();

  await esperarStatus(await api.delete(s, '/me'), 204);

  await test.step('token antigo deixa de valer', async () => {
    await esperarStatus(await api.get(s, '/auth/me'), 401);
  });
  await test.step('login e renovacao sao recusados', async () => {
    await esperarStatus(await s.request.post('/auth/login', { data: { email: s.email, password: s.senha } }), 400);
    await esperarStatus(await s.request.post('/auth/refresh'), 401);
  });
});
```

- [ ] **Step 2: Rodar**

Run: `cd e2e; npx playwright test lgpd`
Expected: "exportação de dados pessoais" e "exclusão de conta" verdes. "Exportação inclui dados financeiros" **vermelho (bug 8)**, falhando no `toContain('Conta LGPD E2E')`. Precisa do `core-finance-service` no ar.

- [ ] **Step 3: Commit**

```bash
git add e2e/src/tests/lgpd.spec.ts
git commit -m "test(e2e): jornada LGPD (exportacao e exclusao)"
```

---

### Tarefa 4: Limites do plano FREE

**Files:**
- Create: `e2e/src/lib/core-finance.ts`, `e2e/src/tests/limites-free.spec.ts`

**Interfaces (Produces):**
- `interface NoCategoria { id; name; children: NoCategoria[] }`.
- `arvoreCategorias(s): Promise<NoCategoria[]>`.
- `categoriaComSubcategoria(s): Promise<{ categoryId: string; subCategoryId: string }>`.
- `hoje(): string` no formato `YYYY-MM-DD`.

**Consumes:** `CSV_EXTRATO` (Tarefa 2).

- [ ] **Step 1: Criar `e2e/src/lib/core-finance.ts`**

```ts
import { lerJson } from './http';
import { api, Sessao } from './sessao';

export interface NoCategoria {
  id: string;
  name: string;
  children: NoCategoria[];
}

export async function arvoreCategorias(s: Sessao): Promise<NoCategoria[]> {
  return lerJson<NoCategoria[]>(await api.get(s, '/categories'), 200);
}

export async function categoriaComSubcategoria(s: Sessao): Promise<{ categoryId: string; subCategoryId: string }> {
  const pai = (await arvoreCategorias(s)).find((categoria) => categoria.children.length > 0);
  if (!pai) throw new Error('Nenhuma categoria do sistema com subcategoria. O seed de categorias padrao rodou?');
  return { categoryId: pai.id, subCategoryId: pai.children[0].id };
}

export function hoje(): string {
  return new Date().toISOString().slice(0, 10);
}
```

- [ ] **Step 2: Criar `e2e/src/tests/limites-free.spec.ts`**

```ts
import { CSV_EXTRATO } from '../fixtures/arquivos';
import { arvoreCategorias, categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { api } from '../lib/sessao';
import { expect, test } from '../lib/test';

test('contas: 2 no FREE, a terceira pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  await esperarStatus(await api.post(s, '/accounts', { name: 'Conta 1' }), 201);
  await esperarStatus(await api.post(s, '/accounts', { name: 'Conta 2' }), 201);

  const bloqueio = await lerJson(await api.post(s, '/accounts', { name: 'Conta 3' }), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'accounts_active', limit: 2 });
});

test('metas: 2 no FREE, a terceira pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  await esperarStatus(await api.post(s, '/goals', { name: 'Meta 1', targetAmount: 100 }), 201);
  await esperarStatus(await api.post(s, '/goals', { name: 'Meta 2', targetAmount: 100 }), 201);

  const bloqueio = await lerJson(await api.post(s, '/goals', { name: 'Meta 3', targetAmount: 100 }), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'goals_active', limit: 2 });
});

test('orcamentos: 3 no FREE, o quarto pede upgrade', async ({ novaSessao }) => {
  const s = await novaSessao();
  const categorias = (await arvoreCategorias(s)).slice(0, 4).map((c) => c.id);
  expect(categorias, 'precisa de 4 categorias raiz do sistema').toHaveLength(4);
  const agora = new Date();
  const orcamento = (categoryId: string) => ({
    categoryId,
    monthlyLimit: 500,
    month: agora.getMonth() + 1,
    year: agora.getFullYear(),
  });

  for (const categoryId of categorias.slice(0, 3)) {
    await esperarStatus(await api.post(s, '/budgets/upsert', orcamento(categoryId)), 200);
  }
  const bloqueio = await lerJson(await api.post(s, '/budgets/upsert', orcamento(categorias[3])), 402);
  expect(bloqueio).toMatchObject({ featureKey: 'budgets_active', limit: 3 });
});

test('transacoes: 50 por mes no FREE', async ({ novaSessao }) => {
  const s = await novaSessao();
  const categoria = await categoriaComSubcategoria(s);
  const lote = (quantidade: number) =>
    Array.from({ length: quantidade }, (_, i) => ({
      description: `Lote E2E ${i + 1}`,
      amount: 10,
      type: 'expense',
      ...categoria,
      transactionDate: hoje(),
    }));

  await test.step('lote de 51 e recusado inteiro', async () => {
    const bloqueio = await lerJson(await api.post(s, '/transactions/bulk', { transactions: lote(51) }), 402);
    expect(bloqueio).toMatchObject({ featureKey: 'transactions_per_month', limit: 50 });
  });

  await test.step('lote de 50 passa e a proxima transacao e recusada', async () => {
    const criado = await lerJson<{ count: number }>(await api.post(s, '/transactions/bulk', { transactions: lote(50) }), 201);
    expect(criado.count).toBe(50);
    await esperarStatus(await api.post(s, '/transactions', lote(1)[0]), 402);
  });
});

test('recursos pagos respondem 402 no FREE', async ({ novaSessao }) => {
  const s = await novaSessao();

  for (const rota of ['/analytics/overview', '/analytics/financial-rule', '/analytics/subscriptions', '/analytics/budget-variance']) {
    await test.step(`GET ${rota}`, async () => esperarStatus(await api.get(s, rota), 402));
  }
  for (const rota of ['/analytics/budget-spending', '/analytics/summary']) {
    await test.step(`GET ${rota} continua liberado`, async () => esperarStatus(await api.get(s, rota), 200));
  }
  await test.step('leitura de extrato', async () => esperarStatus(await api.upload(s, '/invoices/parse', CSV_EXTRATO), 402));
  await test.step('upload com categorizacao por IA', async () =>
    esperarStatus(await api.upload(s, '/transactions/upload', CSV_EXTRATO), 402));
  await test.step('insights de IA', async () => esperarStatus(await api.post(s, '/ai-insights/generate'), 402));
});
```

- [ ] **Step 3: Rodar**

Run: `cd e2e; npx playwright test limites-free`
Expected: 5 testes verdes. Precisa do `ai-service` no ar para o último passo.

- [ ] **Step 4: Commit**

```bash
git add e2e/src/lib/core-finance.ts e2e/src/tests/limites-free.spec.ts
git commit -m "test(e2e): limites e bloqueios do plano FREE"
```

---

### Tarefa 5: Jornada de pagamento (Stripe real)

**Files:**
- Create: `e2e/src/lib/mailpit.ts`, `e2e/src/lib/planos.ts`, `e2e/src/lib/stripe-checkout.ts`, `e2e/src/lib/stripe-api.ts`, `e2e/src/tests/pagamento.spec.ts`

**Interfaces (Produces):**
- `assuntosRecebidos(destinatario): Promise<string[]>`.
- `type Plano = 'FREE' | 'PRO' | 'FAMILY'`.
- `interface Assinatura { planType; effectivePlanType; status; hadTrial; daysLeftInTrial; isFamilyMember }`.
- `lerAssinatura(s): Promise<Assinatura>`.
- `esperarPlano(s, plano): Promise<void>`, que faz polling por 30 s.
- `CARTOES = { aprovado, recusado }`.
- `preencherCheckout(page, url, email, cartao): Promise<void>` e `pagarCheckout(page, url, email): Promise<void>`.
- `interface AssinaturaStripe { id; status; cancel_at_period_end; customer; items }`.
- `assinaturaDoCliente(email): Promise<AssinaturaStripe>`, `cancelarAgora(id): Promise<void>` e `forcarCobrancaRecusada(a): Promise<void>`.

**Consumes:** Tarefas 2 e 4.

- [ ] **Step 1: Criar `e2e/src/lib/mailpit.ts`**

```ts
import { config } from '../config';

// Sempre por destinatario: o Mailpit guarda e-mails de execucoes anteriores.
export async function assuntosRecebidos(destinatario: string): Promise<string[]> {
  const url = `${config.mailpitApiUrl}/api/v1/search?query=${encodeURIComponent(`to:"${destinatario}"`)}`;
  const resposta = await fetch(url);
  if (!resposta.ok) throw new Error(`Mailpit respondeu ${resposta.status} em ${url}`);
  const corpo = (await resposta.json()) as { messages: { Subject: string }[] };
  return corpo.messages.map((mensagem) => mensagem.Subject);
}
```

- [ ] **Step 2: Criar `e2e/src/lib/planos.ts`**

```ts
import { expect } from '@playwright/test';
import { lerJson } from './http';
import { api, Sessao } from './sessao';

export type Plano = 'FREE' | 'PRO' | 'FAMILY';

export interface Assinatura {
  planType: Plano;
  effectivePlanType: Plano;
  status: string;
  hadTrial: boolean;
  daysLeftInTrial: number | null;
  isFamilyMember: boolean;
}

export async function lerAssinatura(s: Sessao): Promise<Assinatura> {
  return lerJson<Assinatura>(await api.get(s, '/subscriptions/me'), 200);
}

// Polling: o plano muda por webhook do Stripe ou por evento Redis, nunca na hora.
export async function esperarPlano(s: Sessao, plano: Plano): Promise<void> {
  await expect
    .poll(async () => (await lerAssinatura(s)).effectivePlanType, {
      timeout: 30_000,
      message: `plano de ${s.email} nao virou ${plano}. O 'stripe listen' esta rodando?`,
    })
    .toBe(plano);
}
```

- [ ] **Step 3: Criar `e2e/src/lib/stripe-checkout.ts`**

```ts
import { Page } from '@playwright/test';
import { config } from '../config';

export const CARTOES = { aprovado: '4242424242424242', recusado: '4000000000000002' };

// Pagina de terceiros (checkout.stripe.com). Se a Stripe mudar o layout, os
// seletores abaixo quebram sem que isso seja bug do FinWise.
export async function preencherCheckout(page: Page, checkoutUrl: string, email: string, cartao: string): Promise<void> {
  await page.goto(checkoutUrl);
  const campoEmail = page.locator('#email');
  if (await campoEmail.isEditable().catch(() => false)) await campoEmail.fill(email);
  await page.locator('#cardNumber').fill(cartao);
  await page.locator('#cardExpiry').fill('12/34');
  await page.locator('#cardCvc').fill('123');
  const nome = page.locator('#billingName');
  if (await nome.isVisible().catch(() => false)) await nome.fill('Usuario E2E');
  await page.getByTestId('hosted-payment-submit-button').click();
}

// Espera a requisicao de navegacao para a URL de sucesso, e nao a carga da
// pagina: o finwise-hub (localhost:8080) nao precisa estar no ar.
export async function pagarCheckout(page: Page, checkoutUrl: string, email: string): Promise<void> {
  const destino = config.checkoutSuccessUrl.split('?')[0];
  const redirecionou = page.waitForRequest(
    (requisicao) => requisicao.isNavigationRequest() && requisicao.url().startsWith(destino),
    { timeout: 60_000 },
  );
  await preencherCheckout(page, checkoutUrl, email, CARTOES.aprovado);
  await redirecionou;
}
```

- [ ] **Step 4: Criar `e2e/src/lib/stripe-api.ts`**

```ts
import { expect } from '@playwright/test';
import { config } from '../config';

export interface AssinaturaStripe {
  id: string;
  status: string;
  cancel_at_period_end: boolean;
  customer: string;
  items: { data: { price: { unit_amount: number } }[] };
}

async function stripe<T>(metodo: 'GET' | 'POST' | 'DELETE', caminho: string, form?: Record<string, string>): Promise<T> {
  const resposta = await fetch(`https://api.stripe.com/v1${caminho}`, {
    method: metodo,
    headers: {
      Authorization: `Bearer ${config.stripeSecretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: form ? new URLSearchParams(form).toString() : undefined,
  });
  const corpo = await resposta.json();
  if (!resposta.ok) throw new Error(`Stripe ${metodo} ${caminho} -> ${resposta.status}: ${JSON.stringify(corpo)}`);
  return corpo as T;
}

// Endpoints de listagem (consistentes), nao os de busca (com atraso de indexacao).
export async function assinaturaDoCliente(email: string): Promise<AssinaturaStripe> {
  const clientes = await stripe<{ data: { id: string }[] }>('GET', `/customers?email=${encodeURIComponent(email)}`);
  expect(clientes.data, `esperava 1 customer no Stripe com ${email}`).toHaveLength(1);
  const assinaturas = await stripe<{ data: AssinaturaStripe[] }>(
    'GET',
    `/subscriptions?customer=${clientes.data[0].id}&status=all`,
  );
  expect(assinaturas.data, `esperava 1 assinatura no Stripe para ${email}`).toHaveLength(1);
  return assinaturas.data[0];
}

export async function cancelarAgora(assinaturaId: string): Promise<void> {
  await stripe('DELETE', `/subscriptions/${assinaturaId}`);
}

// Troca o cartao por um que o Stripe aceita cadastrar mas recusa cobrar, e
// antecipa o ciclo para gerar uma cobranca agora.
export async function forcarCobrancaRecusada(assinatura: AssinaturaStripe): Promise<void> {
  const cartao = await stripe<{ id: string }>('POST', '/payment_methods/pm_card_chargeCustomerFail/attach', {
    customer: assinatura.customer,
  });
  await stripe('POST', `/subscriptions/${assinatura.id}`, {
    default_payment_method: cartao.id,
    billing_cycle_anchor: 'now',
    proration_behavior: 'none',
  });
}
```

- [ ] **Step 5: Criar `e2e/src/tests/pagamento.spec.ts`**

```ts
import { categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api } from '../lib/sessao';
import { pagarCheckout } from '../lib/stripe-checkout';
import { assinaturaDoCliente, cancelarAgora } from '../lib/stripe-api';
import { expect, test } from '../lib/test';

test('jornada principal: cadastro, upgrade PRO pelo Stripe, uso e cancelamento', async ({ novaSessao, page }) => {
  const suave = expect.configure({ soft: true });
  const s = await novaSessao();
  const statusDoOverview = async () => (await api.get(s, '/analytics/overview')).status();

  await test.step('ambiente com pagamentos pelo Stripe', async () => {
    const configuracao = await lerJson(await s.request.get('/billing/config'), 200);
    expect(configuracao, 'billing-service precisa de PAYMENTS_ENABLED=true e PAYMENT_PROVIDER=stripe').toEqual({
      paymentsEnabled: true,
      provider: 'stripe',
    });
  });

  await test.step('cadastro chega como FREE, com e-mail de boas-vindas', async () => {
    const me = await lerJson<{ currentPlan: { effectivePlanType: string } }>(await api.get(s, '/auth/me'), 200);
    expect(me.currentPlan.effectivePlanType).toBe('FREE');
    await expect.poll(() => assuntosRecebidos(s.email), { timeout: 20_000 }).toContain('Bem-vindo(a) ao FinWise!');
  });

  await test.step('FREE: analytics avancado bloqueado', async () => {
    expect(await statusDoOverview()).toBe(402);
  });

  await test.step('paga o PRO no Checkout do Stripe', async () => {
    const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
      await api.post(s, '/subscriptions/checkout', { planType: 'PRO' }),
      201,
    );
    expect(checkoutUrl).toMatch(/^https:\/\/checkout\.stripe\.com\//);
    await pagarCheckout(page, checkoutUrl, s.email);
    await esperarPlano(s, 'PRO');
  });

  await test.step('PRO: analytics avancado liberado', async () => {
    await expect.poll(statusDoOverview, { timeout: 30_000 }).toBe(200);
  });

  await test.step('fatura paga e e-mail de pagamento confirmado (bug 1)', async () => {
    await suave
      .poll(
        async () =>
          (await lerJson<{ status: string }[]>(await api.get(s, '/subscriptions/me/invoices'), 200)).map((f) => f.status),
        { timeout: 30_000, message: 'invoice.paid nao gerou fatura' },
      )
      .toEqual(['PAID']);
    await suave
      .poll(() => assuntosRecebidos(s.email), { timeout: 30_000 })
      .toContain('Pagamento confirmado — FinWise');
  });

  await test.step('usa conta, transacao, orcamento e meta', async () => {
    const conta = await lerJson<{ id: string }>(await api.post(s, '/accounts', { name: 'Conta Corrente E2E' }), 201);
    const categoria = await categoriaComSubcategoria(s);
    const transacao = await lerJson<{ id: string }>(
      await api.post(s, '/transactions', {
        description: 'Mercado E2E',
        amount: 150.5,
        type: 'expense',
        ...categoria,
        accountId: conta.id,
        transactionDate: hoje(),
      }),
      201,
    );
    const lista = await lerJson<{ data: { id: string }[] }>(await api.get(s, '/transactions', { search: 'Mercado E2E' }), 200);
    expect(lista.data.map((t) => t.id)).toContain(transacao.id);

    const agora = new Date();
    await esperarStatus(
      await api.post(s, '/budgets/upsert', {
        categoryId: categoria.categoryId,
        monthlyLimit: 1000,
        month: agora.getMonth() + 1,
        year: agora.getFullYear(),
      }),
      200,
    );
    await esperarStatus(await api.post(s, '/goals', { name: 'Reserva E2E', targetAmount: 5000 }), 201);
  });

  await test.step('cancelar agenda o fim, aqui e no Stripe', async () => {
    const resposta = await lerJson<{ cancelAtPeriodEnd: boolean }>(await api.post(s, '/subscriptions/me/cancel'), 200);
    expect(resposta.cancelAtPeriodEnd).toBe(true);
    expect((await lerAssinatura(s)).effectivePlanType).toBe('PRO');
    expect((await assinaturaDoCliente(s.email)).cancel_at_period_end).toBe(true);
  });

  await test.step('fim do periodo: Stripe encerra e o plano volta a FREE', async () => {
    await cancelarAgora((await assinaturaDoCliente(s.email)).id);
    await esperarPlano(s, 'FREE');
    await expect.poll(statusDoOverview, { timeout: 30_000 }).toBe(402);
  });
});
```

- [ ] **Step 6: Rodar (primeira vez com browser visível)**

Pré-requisitos, em um segundo terminal:
- `stripe listen --forward-to localhost:9000/webhooks/payments` rodando;
- o `whsec_` impresso por esse comando no `PAYMENT_WEBHOOK_SECRET` do billing-service (ver README).

Run: `cd e2e; npx playwright test pagamento --headed`
Expected: a jornada termina com **uma única falha soft**, no passo "fatura paga e e-mail de pagamento confirmado (bug 1)". Todos os outros passos ficam verdes.
- Se um seletor do Checkout não existir, ajuste `preencherCheckout` olhando o trace (`npm run report`).
- Se o passo de fatura ficar **verde**, o bug 1 não existe. Registre isso no relatório final.

- [ ] **Step 7: Commit**

```bash
git add e2e/src/lib e2e/src/tests/pagamento.spec.ts
git commit -m "test(e2e): jornada de pagamento com Stripe real"
```

---

### Tarefa 6: Variações de billing

**Files:**
- Create: `e2e/src/lib/admin.ts`, `e2e/src/tests/billing-variacoes.spec.ts`

**Interfaces (Produces):** `criarCupom(codigo: string, percentual: number, planoId: string): Promise<void>`.

**Consumes:** Tarefas 2 e 5.

- [ ] **Step 1: Criar `e2e/src/lib/admin.ts`**

```ts
import { config } from '../config';

let tokenAdmin: string | undefined;

async function autenticar(): Promise<string> {
  // Um login por execucao: o admin-service limita 5 logins a cada 10 min e
  // nao tem modo integration-test.
  if (tokenAdmin) return tokenAdmin;
  const resposta = await fetch(`${config.adminApiUrl}/admin/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword }),
  });
  if (!resposta.ok) throw new Error(`login do admin falhou: ${resposta.status} ${await resposta.text()}`);
  tokenAdmin = ((await resposta.json()) as { accessToken: string }).accessToken;
  return tokenAdmin;
}

async function admin<T>(metodo: 'POST' | 'PATCH', caminho: string, corpo: unknown): Promise<T> {
  const resposta = await fetch(`${config.adminApiUrl}${caminho}`, {
    method: metodo,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${await autenticar()}` },
    body: JSON.stringify(corpo),
  });
  if (!resposta.ok) throw new Error(`admin ${metodo} ${caminho} -> ${resposta.status}: ${await resposta.text()}`);
  return (await resposta.json()) as T;
}

export async function criarCupom(codigo: string, percentual: number, planoId: string): Promise<void> {
  const promocao = await admin<{ id: string }>('POST', '/admin/promotions', {
    name: `Promo ${codigo}`,
    discountType: 'PERCENTAGE',
    discountValue: percentual,
    applicablePlanId: planoId,
    startsAt: new Date(Date.now() - 60_000).toISOString(),
  });
  await admin('PATCH', `/admin/promotions/${promocao.id}/status`, { status: 'ACTIVE' });
  await admin('POST', '/admin/coupons', { promotionId: promocao.id, code: codigo });
}
```

- [ ] **Step 2: Criar `e2e/src/tests/billing-variacoes.spec.ts`**

```ts
import { criarCupom } from '../lib/admin';
import { lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { CARTOES, pagarCheckout, preencherCheckout } from '../lib/stripe-checkout';
import { assinaturaDoCliente, forcarCobrancaRecusada } from '../lib/stripe-api';
import { expect, test } from '../lib/test';
import type { Page } from '@playwright/test';

async function assinarPro(s: Sessao, page: Page, couponCode?: string): Promise<void> {
  const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
    await api.post(s, '/subscriptions/checkout', { planType: 'PRO', couponCode }),
    201,
  );
  await pagarCheckout(page, checkoutUrl, s.email);
  await esperarPlano(s, 'PRO');
}

test('trial de 7 dias direto para usuario novo (bug 2)', async ({ novaSessao }) => {
  const s = await novaSessao();

  const ativado = await lerJson<{ daysLeft: number }>(await api.post(s, '/subscriptions/trial'), 201);
  expect(ativado.daysLeft).toBe(7);
  expect(await lerAssinatura(s)).toMatchObject({
    effectivePlanType: 'PRO',
    status: 'TRIAL',
    hadTrial: true,
    daysLeftInTrial: 7,
  });
  await expect.poll(() => assuntosRecebidos(s.email), { timeout: 20_000 }).toContain('Seu trial Pro de 7 dias comecou');

  const segundo = await api.post(s, '/subscriptions/trial');
  expect(segundo.status()).toBe(409);
  expect(await segundo.json()).toEqual({ message: 'O período de trial já foi utilizado.' });
});

test('cupom de 50% reduz o preco cobrado no Stripe', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  const planos = await lerJson<{ id: string; type: string; price: number }[]>(await s.request.get('/plans'), 200);
  const pro = planos.find((plano) => plano.type === 'PRO');
  if (!pro) throw new Error('plano PRO nao encontrado em GET /plans');

  await test.step('cupom inexistente e recusado', async () => {
    const resposta = await api.post(s, '/subscriptions/checkout', { planType: 'PRO', couponCode: 'NAOEXISTE' });
    expect(resposta.status()).toBe(404);
    expect(await resposta.json()).toEqual({ message: 'Cupom inválido ou revogado.' });
  });

  const codigo = `E2E${Date.now()}`;
  await test.step('admin cria o cupom e o usuario paga com ele', async () => {
    await criarCupom(codigo, 50, pro.id);
    await assinarPro(s, page, codigo);
  });

  await test.step('o Stripe cobra metade do preco', async () => {
    const assinatura = await assinaturaDoCliente(s.email);
    expect(assinatura.items.data[0].price.unit_amount).toBe(Math.round(pro.price * 0.5 * 100));
  });

  await test.step('o mesmo cupom nao vale de novo', async () => {
    const resposta = await api.post(s, '/subscriptions/coupon/apply', { couponCode: codigo });
    expect(resposta.status()).toBe(422);
    expect(await resposta.json()).toEqual({ message: 'Este cupom já foi utilizado por este usuário.' });
  });
});

test('cartao recusado no Checkout mantem o usuario no FREE', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
    await api.post(s, '/subscriptions/checkout', { planType: 'PRO' }),
    201,
  );

  await preencherCheckout(page, checkoutUrl, s.email, CARTOES.recusado);

  await expect(page.getByText(/declined|recusado/i).first()).toBeVisible({ timeout: 30_000 });
  expect((await lerAssinatura(s)).effectivePlanType).toBe('FREE');
});

test('cobranca recorrente recusada: e-mail de falha e assinatura em atraso (bugs 1 e 3)', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  await assinarPro(s, page);

  await forcarCobrancaRecusada(await assinaturaDoCliente(s.email));

  await expect
    .poll(() => assuntosRecebidos(s.email), { timeout: 60_000 })
    .toContain('Não conseguimos processar seu pagamento — FinWise');
  const resposta = await api.get(s, '/subscriptions/me');
  expect(resposta.status(), 'GET /subscriptions/me nao pode quebrar com assinatura em atraso').toBe(200);
  expect((await resposta.json()).status).toBe('PAST_DUE');
});

test('voltar para FREE encerra a cobranca no Stripe (bug 4)', async ({ novaSessao, page }) => {
  const s = await novaSessao();
  await assinarPro(s, page);

  await lerJson(await api.put(s, '/subscriptions/me/plan', { planType: 'FREE' }), 200);

  await expect
    .poll(
      async () => {
        const assinatura = await assinaturaDoCliente(s.email);
        return assinatura.status === 'canceled' || assinatura.cancel_at_period_end;
      },
      { timeout: 15_000, message: 'assinatura no Stripe continua cobrando depois do downgrade' },
    )
    .toBe(true);
});
```

- [ ] **Step 3: Rodar**

Pré-requisito: `admin-service` no ar em `:4001`, com o seed do admin aplicado (`npm run seed` no admin-service).

Run: `cd e2e; npx playwright test billing-variacoes`
Expected:

| Teste | Resultado |
|---|---|
| trial direto | **vermelho (bug 2)**: 409 "Assinatura não encontrada." |
| cupom | verde |
| cartão recusado | verde |
| cobrança recorrente | **vermelho (bug 1)**: o e-mail não chega |
| voltar para FREE | **vermelho (bug 4)** |

Se o teste de cobrança recorrente falhar numa chamada ao Stripe (erro em `forcarCobrancaRecusada`) em vez de falhar no e-mail, o problema está no helper, não no bug. Veja o Review Focus.

- [ ] **Step 4: Commit**

```bash
git add e2e/src/lib/admin.ts e2e/src/tests/billing-variacoes.spec.ts
git commit -m "test(e2e): variacoes de billing (trial, cupom, recusa, downgrade)"
```

---

### Tarefa 7: Plano Família

**Files:**
- Create: `e2e/src/tests/familia.spec.ts`

**Interfaces:** Consome as Tarefas 2, 4 e 5.

- [ ] **Step 1: Criar `e2e/src/tests/familia.spec.ts`**

```ts
import { randomUUID } from 'node:crypto';
import { categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { assuntosRecebidos } from '../lib/mailpit';
import { esperarPlano, lerAssinatura } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { pagarCheckout } from '../lib/stripe-checkout';
import { expect, test } from '../lib/test';

async function nomesDasContasDaFamilia(s: Sessao): Promise<string[]> {
  const contas = await lerJson<{ name: string }[]>(await api.get(s, '/accounts', { scope: 'family' }), 200);
  return contas.map((conta) => conta.name);
}

test('plano Familia: convite, dados compartilhados e remocao', async ({ novaSessao, page }) => {
  const dono = await novaSessao();
  const membro = await novaSessao();
  const recusante = await novaSessao();

  await test.step('sem o plano Familia o convite e recusado', async () => {
    const resposta = await api.post(dono, '/subscriptions/family/invite', { email: membro.email });
    expect(resposta.status()).toBe(409);
    expect(await resposta.json()).toEqual({ message: 'É necessário o plano Família para convidar membros.' });
  });

  await test.step('dono paga o plano Familia', async () => {
    const { checkoutUrl } = await lerJson<{ checkoutUrl: string }>(
      await api.post(dono, '/subscriptions/checkout', { planType: 'FAMILY' }),
      201,
    );
    await pagarCheckout(page, checkoutUrl, dono.email);
    await esperarPlano(dono, 'FAMILY');
  });

  let memberId = '';
  await test.step('convite chega por e-mail e e aceito', async () => {
    memberId = (await lerJson<{ memberId: string }>(await api.post(dono, '/subscriptions/family/invite', { email: membro.email }), 201)).memberId;
    await expect
      .poll(() => assuntosRecebidos(membro.email), { timeout: 20_000 })
      .toContain('Voce foi convidado para um grupo familiar no FinWise');

    const { invites } = await lerJson<{ invites: { memberId: string; ownerEmail: string }[] }>(
      await api.get(membro, '/subscriptions/family/invites'),
      200,
    );
    expect(invites).toEqual([expect.objectContaining({ memberId, ownerEmail: dono.email })]);

    await esperarStatus(await api.post(membro, `/subscriptions/family/accept/${memberId}`), 200);
    await esperarPlano(membro, 'FAMILY');
    expect((await lerAssinatura(membro)).isFamilyMember).toBe(true);
  });

  await test.step('convite recusado nao pode ser recusado de novo', async () => {
    const convite = await lerJson<{ memberId: string }>(
      await api.post(dono, '/subscriptions/family/invite', { email: recusante.email }),
      201,
    );
    await esperarStatus(await api.post(recusante, `/subscriptions/family/invites/${convite.memberId}/decline`), 200);
    await esperarStatus(await api.post(recusante, `/subscriptions/family/invites/${convite.memberId}/decline`), 404);
  });

  await test.step('dono nao pode se convidar', async () => {
    const resposta = await api.post(dono, '/subscriptions/family/invite', { email: dono.email });
    expect(resposta.status()).toBe(409);
    expect(await resposta.json()).toEqual({ message: 'Você não pode se convidar.' });
  });

  await test.step('membro ve so o que o dono compartilhou', async () => {
    const categoria = await categoriaComSubcategoria(dono);
    const casa = await lerJson<{ id: string }>(await api.post(dono, '/accounts', { name: 'Conta Casa E2E', sharedWithFamily: true }), 201);
    const pessoal = await lerJson<{ id: string }>(await api.post(dono, '/accounts', { name: 'Conta Pessoal E2E' }), 201);
    for (const [descricao, accountId] of [['Aluguel E2E', casa.id], ['Presente E2E', pessoal.id]]) {
      await esperarStatus(
        await api.post(dono, '/transactions', { description: descricao, amount: 100, type: 'expense', ...categoria, accountId, transactionDate: hoje() }),
        201,
      );
    }

    await expect.poll(() => nomesDasContasDaFamilia(membro), { timeout: 30_000 }).toContain('Conta Casa E2E');
    expect(await nomesDasContasDaFamilia(membro)).not.toContain('Conta Pessoal E2E');

    const transacoes = await lerJson<{ data: { description: string }[] }>(
      await api.get(membro, '/transactions', { scope: 'family', search: 'E2E' }),
      200,
    );
    const descricoes = transacoes.data.map((t) => t.description);
    expect(descricoes).toContain('Aluguel E2E');
    expect(descricoes).not.toContain('Presente E2E');

    await esperarStatus(await api.get(membro, '/accounts', { scope: randomUUID() }), 403);
  });

  await test.step('removido do grupo, membro volta ao FREE e perde a visao', async () => {
    await esperarStatus(await api.delete(dono, `/subscriptions/family/members/${memberId}`), 204);
    await esperarPlano(membro, 'FREE');
    await expect.poll(() => nomesDasContasDaFamilia(membro), { timeout: 30_000 }).not.toContain('Conta Casa E2E');
  });
});
```

- [ ] **Step 2: Rodar**

Run: `cd e2e; npx playwright test familia`
Expected: verde.
- Se o membro não virar `FAMILY` depois de aceitar o convite, anote como **bug novo**. O levantamento mostrou que o membro não tem `UserSubscription` (o mesmo efeito do bug 2), e a herança do plano pode depender dessa linha. Não mude o teste para contornar.

- [ ] **Step 3: Commit**

```bash
git add e2e/src/tests/familia.spec.ts
git commit -m "test(e2e): jornada do plano Familia"
```

---

### Tarefa 8: Importação com IA e insights

**Files:**
- Modify: `e2e/src/lib/planos.ts`
- Create: `e2e/src/tests/importacao-ia.spec.ts`

**Interfaces (Produces):** `ativarTrialPro(s: Sessao, opcoes?: { renovarToken?: boolean }): Promise<void>`. Por padrão ele renova o token.

**Consumes:** Tarefas 2, 4 e 5.

- [ ] **Step 1: Acrescentar `ativarTrialPro` a `e2e/src/lib/planos.ts`**

Trocar os imports do topo por `import { esperarStatus, lerJson } from './http';` e `import { api, renovarToken, Sessao } from './sessao';`, e acrescentar ao final:

```ts
export async function ativarTrialPro(s: Sessao, opcoes: { renovarToken?: boolean } = {}): Promise<void> {
  // CONTORNO DO BUG 2: o cadastro nao cria a assinatura no billing e o trial
  // responde 409 sem ela. Remover o PUT quando o bug for corrigido.
  await esperarStatus(await api.put(s, '/subscriptions/me/plan', { planType: 'FREE' }), 200);
  await esperarStatus(await api.post(s, '/subscriptions/trial'), 201);
  // O ai-service le o plano do JWT (bug 7); sem renovar, o token ainda diz FREE.
  if (opcoes.renovarToken ?? true) await renovarToken(s);
}
```

- [ ] **Step 2: Criar `e2e/src/tests/importacao-ia.spec.ts`**

```ts
import { CSV_EXTRATO } from '../fixtures/arquivos';
import { categoriaComSubcategoria, hoje } from '../lib/core-finance';
import { esperarStatus, lerJson } from '../lib/http';
import { ativarTrialPro } from '../lib/planos';
import { api, Sessao } from '../lib/sessao';
import { expect, test } from '../lib/test';

interface ItemPrevia {
  description: string;
  amount: number;
  date: string;
  type: 'income' | 'expense';
  categoryId: string | null;
  subCategoryId: string | null;
}

async function consentirIa(s: Sessao): Promise<void> {
  await esperarStatus(await api.post(s, '/me/consents', { aiProcessing: true }), 200);
}

async function criarTransacao(s: Sessao): Promise<void> {
  await esperarStatus(
    await api.post(s, '/transactions', {
      description: 'Supermercado E2E',
      amount: 320,
      type: 'expense',
      ...(await categoriaComSubcategoria(s)),
      transactionDate: hoje(),
    }),
    201,
  );
}

test('importacao de extrato pelo fluxo do app', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  await test.step('sem consentimento de IA a leitura e recusada', async () => {
    const resposta = await api.upload(s, '/invoices/parse', CSV_EXTRATO);
    expect(resposta.status()).toBe(403);
    expect(await resposta.json()).toMatchObject({ code: 'AI_PROCESSING_DISABLED' });
  });

  await consentirIa(s);

  const previa = await test.step('le o extrato e a IA sugere categorias', async () => {
    const corpo = await lerJson<{ totalFound: number; transactions: ItemPrevia[] }>(
      await api.upload(s, '/invoices/parse', CSV_EXTRATO),
      200,
    );
    expect(corpo.totalFound).toBe(2);
    expect(corpo.transactions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ description: 'Padaria Pao Quente', amount: 12.5, type: 'expense' }),
        expect.objectContaining({ description: 'Posto Shell', amount: 150, type: 'expense' }),
      ]),
    );
    for (const item of corpo.transactions) {
      expect(item.categoryId, `IA nao categorizou "${item.description}". ai-service e GEMINI_API_KEY ok?`).toBeTruthy();
      expect(item.subCategoryId).toBeTruthy();
    }
    return corpo.transactions;
  });

  await test.step('confirma a importacao', async () => {
    const arquivo = await lerJson<{ id: string }>(
      await api.post(s, '/imported-files', { fileName: CSV_EXTRATO.name, fileType: 'csv', transactionsCount: 2 }),
      201,
    );
    const criado = await lerJson<{ count: number }>(
      await api.post(s, '/transactions/bulk', {
        importedFileId: arquivo.id,
        transactions: previa.map((item) => ({
          description: item.description,
          amount: item.amount,
          type: item.type,
          categoryId: item.categoryId,
          subCategoryId: item.subCategoryId,
          transactionDate: item.date.slice(0, 10),
        })),
      }),
      201,
    );
    expect(criado.count).toBe(2);

    const arquivos = await lerJson<{ fileName: string }[]>(await api.get(s, '/imported-files'), 200);
    expect(arquivos.map((a) => a.fileName)).toContain(CSV_EXTRATO.name);
    const lista = await lerJson<{ data: { type: string }[] }>(await api.get(s, '/transactions', { search: 'Posto Shell' }), 200);
    expect(lista.data.map((t) => t.type)).toEqual(['expense']);
  });
});

test('upload direto grava despesas como despesa (bug 5)', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  await consentirIa(s);

  const corpo = await lerJson<{ uploaded: unknown[] }>(await api.upload(s, '/transactions/upload', CSV_EXTRATO), 200);
  expect(corpo.uploaded).toHaveLength(2);

  const lista = await lerJson<{ data: { type: string }[] }>(await api.get(s, '/transactions'), 200);
  expect(lista.data.map((t) => t.type)).toEqual(['expense', 'expense']);
});

test('insights de IA', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  await criarTransacao(s);

  const gerados = await lerJson<{ title: string; description: string; type: string }[]>(
    await api.post(s, '/ai-insights/generate'),
    200,
  );
  expect(gerados.length).toBeGreaterThanOrEqual(1);
  expect(gerados.length).toBeLessThanOrEqual(4);
  for (const insight of gerados) {
    expect(['saving', 'alert', 'tip']).toContain(insight.type);
    expect(insight.title.length).toBeGreaterThan(0);
  }

  const lidos = await lerJson<unknown[]>(await api.get(s, '/ai-insights'), 200);
  expect(lidos).toHaveLength(gerados.length);
});

test('insights logo apos o upgrade, sem renovar o token (bug 7)', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s, { renovarToken: false });
  await criarTransacao(s);

  await esperarStatus(await api.post(s, '/ai-insights/generate'), 200);
});

test('analytics avancado com PRO', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  await criarTransacao(s);

  const overview = await lerJson<Record<string, unknown>>(await api.get(s, '/analytics/overview'), 200);
  for (const campo of ['period', 'totalSpent', 'totalIncome', 'financialRule', 'healthGoal', 'spendingByCategory']) {
    expect(overview).toHaveProperty(campo);
  }
  const regra = await lerJson<Record<string, unknown>>(await api.get(s, '/analytics/financial-rule'), 200);
  for (const campo of ['totalIncome', 'essentialPercent', 'lifestylePercent', 'savingsPercent']) {
    expect(regra).toHaveProperty(campo);
  }
  expect(Array.isArray(await lerJson(await api.get(s, '/analytics/budget-variance'), 200))).toBe(true);
  expect(Array.isArray(await lerJson(await api.get(s, '/analytics/subscriptions'), 200))).toBe(true);
});
```

- [ ] **Step 3: Rodar**

Pré-requisito: `ai-service` no ar com `GEMINI_API_KEY` válida (ou Ollama rodando).

Run: `cd e2e; npx playwright test importacao-ia`
Expected:

| Teste | Resultado |
|---|---|
| importação pelo fluxo do app | verde |
| upload direto | **vermelho (bug 5)**: tipos `income` |
| insights de IA | verde |
| insights sem renovar o token | **vermelho (bug 7)**: 402 |
| analytics avançado | verde |

Se "importação" falhar em `categoryId` nulo, a IA não respondeu. Verifique o ai-service antes de suspeitar do fluxo.

- [ ] **Step 4: Commit**

```bash
git add e2e/src/lib/planos.ts e2e/src/tests/importacao-ia.spec.ts
git commit -m "test(e2e): importacao com IA, insights e analytics avancado"
```

---

### Tarefa 9: Patrimônio

**Files:**
- Create: `e2e/src/tests/patrimonio.spec.ts`

**Interfaces:** Consome `ativarTrialPro` (Tarefa 8) e a base (Tarefa 2).

- [ ] **Step 1: Criar `e2e/src/tests/patrimonio.spec.ts`**

```ts
import { esperarStatus, lerJson } from '../lib/http';
import { ativarTrialPro } from '../lib/planos';
import { api } from '../lib/sessao';
import { expect, test } from '../lib/test';

test('FREE nao acessa investimentos e financiamentos (bug 6)', async ({ novaSessao }) => {
  const suave = expect.configure({ soft: true });
  const s = await novaSessao();

  suave((await api.post(s, '/investments', { name: 'CDB FREE', amount: 100 })).status()).toBe(402);
  suave((await api.get(s, '/financings')).status()).toBe(402);
});

test('instituicoes e produtos', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);
  const banco = { name: 'Banco E2E', sigla: 'BE', color: '#0055AA' };

  const criada = await lerJson<{ id: string }>(await api.post(s, '/institutions', banco), 201);
  const duplicada = await api.post(s, '/institutions', banco);
  expect(duplicada.status()).toBe(409);
  expect(await duplicada.json()).toEqual({ message: 'Institution already exists for this user' });

  await esperarStatus(await api.post(s, `/institutions/${criada.id}/products`, { type: 'broker', nickname: 'Corretora E2E' }), 201);
  const lista = await lerJson<{ id: string; products: unknown[] }[]>(await api.get(s, '/institutions'), 200);
  expect(lista.find((i) => i.id === criada.id)?.products).toHaveLength(1);
});

test('investimentos e resumo', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  await esperarStatus(await api.post(s, '/investments', { name: 'CDB E2E', amount: 1000 }), 201);
  await esperarStatus(await api.post(s, '/investments', { name: 'Tesouro E2E', amount: 500 }), 201);

  const lista = await lerJson<{ meta: { total: number } }>(await api.get(s, '/investments'), 200);
  expect(lista.meta.total).toBe(2);
  const resumo = await lerJson<{ totalInvested: number; count: number }>(await api.get(s, '/investments/summary'), 200);
  expect(resumo).toMatchObject({ totalInvested: 1500, count: 2 });
});

test('financiamento com parcela paga', async ({ novaSessao }) => {
  const s = await novaSessao();
  await ativarTrialPro(s);

  const financiamento = await lerJson<{ id: string }>(
    await api.post(s, '/financings', {
      name: 'Carro E2E',
      type: 'vehicle',
      total_amount: 30000,
      monthly_payment: 1000,
      installments_total: 30,
      start_date: '2026-01-10',
    }),
    201,
  );
  await esperarStatus(await api.post(s, `/financings/${financiamento.id}/pay`), 200);

  const resumo = await lerJson<Record<string, number>>(await api.get(s, '/financings/summary'), 200);
  expect(resumo).toMatchObject({ totalDebt: 29000, totalInstallmentsRemaining: 29, count: 1 });
});
```

- [ ] **Step 2: Rodar**

Run: `cd e2e; npx playwright test patrimonio`
Expected: "FREE não acessa" **vermelho (bug 6)**, com as duas falhas soft. Os outros três testes verdes.
- Se o resumo de financiamento vier com números como string (Prisma Decimal), isso também é um defeito de contrato. Registre, e não troque a asserção.

- [ ] **Step 3: Commit**

```bash
git add e2e/src/tests/patrimonio.spec.ts
git commit -m "test(e2e): jornada de patrimonio"
```

---

### Tarefa 10: README

**Files:**
- Create: `e2e/README.md`

- [ ] **Step 1: Escrever `e2e/README.md`**

````markdown
# E2E funcional do FinWise

Testes de ponta a ponta contra os serviços reais: conta, LGPD, limites do FREE,
pagamento no Stripe sandbox, variações de billing, plano Família, importação
com IA e patrimônio. Tudo passa pela API do gateway `:9000`. O browser só é
usado para preencher o Checkout hospedado do Stripe.

**Alguns testes nascem vermelhos de propósito.** Cada um aponta um bug
suspeito. A lista está no plano
`docs/superpowers/plans/2026-09-23-e2e-cadastro-pagamento.md`, na seção "Bugs
suspeitos".

## Pré-requisitos

1. Infra: `podman compose -f docker/docker-compose.yml up -d` (Postgres, Redis,
   Mailpit em `:8025` e gateway em `:9000`).
2. Stripe CLI autenticado (`stripe login`). Em um terminal separado, deixe rodando:
   ```bash
   stripe listen --forward-to localhost:9000/webhooks/payments
   ```
   Copie o `whsec_...` impresso para o `PAYMENT_WEBHOOK_SECRET` do billing-service.
   O valor muda a cada execução do `stripe listen`.
3. `billing-service/.env`:
   - `PAYMENTS_ENABLED=true`
   - `PAYMENT_PROVIDER=stripe`
   - `PAYMENT_API_KEY=sk_test_...` (nunca `sk_live_`)
   - `PAYMENT_WEBHOOK_SECRET=whsec_...` (do passo 2)
   - `PAYMENT_SUCCESS_URL` igual ao `CHECKOUT_SUCCESS_URL` do `e2e/.env`
4. `ai-service/.env` com `GEMINI_API_KEY` válida (ou Ollama rodando).
5. Suba os serviços. Os que aceitam o valor sobem com `NODE_ENV=integration-test`,
   o único modo que desliga os limites de requisição (3 cadastros por hora por IP,
   por exemplo). Em PowerShell, um terminal por serviço:
   ```powershell
   $env:NODE_ENV='integration-test'; npm run dev   # auth, billing, core-finance, ai, notification
   npm run dev                                      # wealth-service (sem limites) e admin-service
   ```
   A variável do shell tem precedência sobre o `.env` (`--env-file` não sobrescreve).
6. admin-service em `:4001` com o seed aplicado (`npm run seed`). Ele não passa
   pelo gateway. O AGENTS.md da raiz cita 3004, mas essa é a porta de produção.
7. `cp e2e/.env.example e2e/.env` e preencha `STRIPE_SECRET_KEY` com a mesma `sk_test_`.

## Rodando

```bash
cd e2e
npm install
npx playwright install chromium   # só na primeira vez
npm test                          # tudo
npx playwright test familia       # uma jornada
npm run test:headed               # ver o Checkout do Stripe
npm run report                    # relatório HTML com trace das falhas
```

## Troubleshooting

- **429 em qualquer rota:** o serviço não está com `NODE_ENV=integration-test`.
  Com o admin-service, são mais de 5 execuções em 10 minutos. Aguarde.
- **Plano não vira PRO (timeout em `esperarPlano`):** o `stripe listen` parou, ou
  o `PAYMENT_WEBHOOK_SECRET` do billing é de uma execução anterior.
- **`paymentsEnabled: false` no primeiro passo do pagamento:** revise o passo 3.
- **E-mail não chega:** o `notification-service` está fora do ar, ou
  `MAILPIT_API_URL` não aponta para `:8025`. A porta 8026 é só da integração
  isolada do notification-service.
- **`categoryId` nulo na importação:** a IA não respondeu. Verifique o ai-service
  e a chave do Gemini.
- **Seletor do Checkout não encontrado:** a página é da Stripe. Rode com
  `--headed`, abra o trace e ajuste `src/lib/stripe-checkout.ts`.
- **"STRIPE_SECRET_KEY precisa ser uma chave de TESTE":** proteção intencional.
  Só `sk_test_` é aceita.
````

- [ ] **Step 2: Rodar a suíte inteira e conferir contra a tabela de bugs**

Run: `cd e2e; npm test; npm run typecheck`
Expected: todos os testes verdes, **exceto** os listados em "Bugs suspeitos". O typecheck não pode ter erros.
- Qualquer vermelho fora da tabela é bug novo ou problema de ambiente. Investigue antes de seguir.

- [ ] **Step 3: Commit**

```bash
git add e2e/README.md
git commit -m "docs(e2e): pre-requisitos, execucao e troubleshooting"
```

---

## Depois deste plano

Um plano separado de **correção dos bugs confirmados**. Ele usa o resultado real da Tarefa 10 como entrada, com TDD e a cobertura de 90% exigida em cada serviço. Ao corrigir o bug 2, remova o contorno em `ativarTrialPro`.
