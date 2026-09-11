# Testes de Integração por Jornadas — auth-service (Piloto) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implementar a suíte de testes de integração por jornadas do `auth-service`, rodando contra Postgres/Redis reais via Podman, com o billing-service stubado por WireMock, cobrindo ≥60% das jornadas de usuário catalogadas.

**Architecture:** Harness por serviço espelhando o monolito. O Podman sobe Postgres+Redis+WireMock; um script exporta env, aplica `prisma migrate deploy` e roda o Jest com `jest.integration.config.js`. Os testes usam `app.inject()` contra o Fastify real; o `billing-service` é stubado via WireMock. Isolamento entre testes via `resetIntegrationDatabase` + flush do Redis.

**Tech Stack:** Node + TypeScript, Fastify 5, Prisma + PostgreSQL, Redis (ioredis), Jest + ts-jest, Podman (`podman compose`), WireMock 3.

**Diretório de trabalho:** `c:\Users\mario\projetos\financas\auth-service` (é um repositório git próprio — commits são feitos aqui).

---

## Notas de contexto (lidas do código real)

- `app` é exportado de `src/app.ts` (Fastify com `fastify-type-provider-zod`). Rotas: `/auth/*`, `/me/*` (privacy), `/internal/users/*`, `/health`.
- `src/config/env.ts` aceita `NODE_ENV='integration-test'` e exige `JWT_SECRET` (≥32), `SERVICE_TOKEN` (≥16), `DATABASE_URL`, `REDIS_URL` (urls), `BILLING_SERVICE_URL` (url). `EXPORT_DIR` opcional.
- `GET /auth/me`, `POST /auth/login`, `POST /auth/register` disparam `getCurrentPlanInfo` → `getPlanFromCache` (Redis) → `getBillingSnapshot` (`GET {BILLING_SERVICE_URL}/internal/subscriptions/:userId/features`). Se billing falhar, cai no plano FREE. Stubamos billing no WireMock para exercitar o caminho real e como discriminador (PRO ≠ fallback FREE).
- Rate limits por rota (`register` 3/h, `login` 5/10min, etc.) — **precisam ser desativados em `integration-test`** senão a suíte recebe 429. Faremos isso via `allowList` no registro do `@fastify/rate-limit` (Task 1).
- Contratos de resposta confirmados:
  - `POST /auth/register` → 201 `{ userId, token, refreshToken, message }`; e-mail duplicado → 400 `{ message: 'User already exists.' }`.
  - `POST /auth/login` → 200 `{ token, refreshToken }`; inválido/deletado → 400 `{ message: 'Invalid credentials.' }`.
  - `POST /auth/refresh` → 200 `{ token, refreshToken }`; token inválido/revogado → 401; usuário ausente → 401.
  - `POST /auth/logout` → 204.
  - `GET /auth/me` (Bearer) → 200 `{ id, email, createdAt, profile, currentPlan }`; sem token → 401 `{ message: 'Unauthorized' }`.
  - `PUT /auth/me` (Bearer) `{ displayName }` → 200 user.
  - `PUT /auth/password` (Bearer) `{ currentPassword, newPassword }` → 204; senha errada → 400; usuário ausente → 404.
  - `GET /me/consents` (Bearer) → 200 consents; `POST /me/consents` (Bearer) parcial → 200 consents.
  - `POST /me/export` (Bearer) → 201 `{ id, status:'pending', createdAt }`; já solicitado nas últimas 24h → 429.
  - `GET /me/export/requests` (Bearer) → 200 lista. `GET /me/export/download/:id` (Bearer) → 200 gzip stream; notReady → 409; expired → 410; notFound → 404.
  - `DELETE /me` (Bearer) → 204.
  - `GET /internal/users/by-email?email=` (X-Service-Token) → 200 user; sem/with token errado → 401; deletado → 404.
  - `GET /internal/users/:id` e `GET /internal/users/:id/consent` (X-Service-Token).
- Models Prisma: `User, Profile, RefreshToken, UserConsent, ConsentLog, DataExportRequest`.
- Portas Podman escolhidas (evitam conflito com dev): Postgres `5433`, Redis `6380`, WireMock `8088`.

---

## Task 1: Desativar rate limit em ambiente de integração

**Files:**
- Modify: `src/app.ts` (registro do `@fastify/rate-limit`, ~linhas 80-89)

- [ ] **Step 1: Aplicar `allowList` quando `NODE_ENV === 'integration-test'`**

Substituir o bloco atual:

```ts
app.register(rateLimit, {
  global: false,
  errorResponseBuilder: function (_request, context) {
    return {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Muitas requisicoes. Tente novamente em: ${context.after}`,
    };
  },
});
```

por:

```ts
app.register(rateLimit, {
  global: false,
  // Em testes de integração, desativamos o rate limit para não bloquear a suíte.
  allowList: env.NODE_ENV === 'integration-test' ? () => true : undefined,
  errorResponseBuilder: function (_request, context) {
    return {
      statusCode: 429,
      error: 'Too Many Requests',
      message: `Muitas requisicoes. Tente novamente em: ${context.after}`,
    };
  },
});
```

- [ ] **Step 2: Garantir que os testes unitários continuam verdes**

Run: `npm test`
Expected: PASS (mesma contagem de antes; `app.ts` é excluído da cobertura unitária, então o threshold não muda).

- [ ] **Step 3: Commit**

```bash
git add src/app.ts
git commit -m "test(integration): disable rate limit under integration-test env"
```

---

## Task 2: Ignorar a pasta de integração nos testes unitários

**Files:**
- Modify: `jest.config.js` (adicionar `testPathIgnorePatterns`)

- [ ] **Step 1: Adicionar `testPathIgnorePatterns` ao config base**

No `jest.config.js`, logo após a linha `moduleNameMapper: { '^@/(.*)$': '<rootDir>/src/$1' },` adicionar:

```js
  testPathIgnorePatterns: ['/node_modules/', '<rootDir>/src/test/integration/'],
```

- [ ] **Step 2: Verificar que `npm test` ignora integração**

Run: `npm test`
Expected: PASS (nenhum teste de integração coletado; suíte unitária intacta).

- [ ] **Step 3: Commit**

```bash
git add jest.config.js
git commit -m "test: ignore integration dir in unit jest config"
```

---

## Task 3: Config de Jest para integração

**Files:**
- Create: `jest.integration.config.js`

- [ ] **Step 1: Criar `jest.integration.config.js`**

```js
const base = require('./jest.config');

module.exports = {
  ...base,
  testMatch: ['<rootDir>/src/test/integration/**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  testTimeout: 180000,
  maxWorkers: 1,
  forceExit: true,
  collectCoverageFrom: [
    'src/**/*.ts',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/server.ts',
    '!src/test/**',
  ],
  coverageDirectory: 'coverage/integration',
  coverageThreshold: undefined,
};
```

- [ ] **Step 2: Commit**

```bash
git add jest.integration.config.js
git commit -m "test(integration): add jest integration config"
```

---

## Task 4: Compose Podman para serviços de integração

**Files:**
- Create: `podman-compose.integration.yml`

- [ ] **Step 1: Criar `podman-compose.integration.yml`**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_USER: postgres
      POSTGRES_PASSWORD: postgres
      POSTGRES_DB: auth_integration
    ports:
      - "5433:5432"
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 3s
      timeout: 3s
      retries: 20

  redis:
    image: redis:7-alpine
    ports:
      - "6380:6379"
    healthcheck:
      test: ["CMD", "redis-cli", "ping"]
      interval: 3s
      timeout: 3s
      retries: 20

  wiremock:
    image: wiremock/wiremock:3.9.2
    command: ["--port", "8080"]
    ports:
      - "8088:8080"
```

- [ ] **Step 2: Validar que os containers sobem e ficam healthy**

Run:
```bash
podman compose -f podman-compose.integration.yml up -d --wait && \
podman compose -f podman-compose.integration.yml ps
```
Expected: Postgres e Redis aparecem como `healthy`; WireMock `running`.

- [ ] **Step 3: Derrubar e commitar**

```bash
podman compose -f podman-compose.integration.yml down -v
git add podman-compose.integration.yml
git commit -m "test(integration): add podman compose for pg/redis/wiremock"
```

---

## Task 5: Scripts de execução (sh + cmd) e npm scripts

**Files:**
- Create: `scripts/test-integration-podman.sh`
- Create: `scripts/test-integration-podman.cmd`
- Modify: `package.json` (scripts)

- [ ] **Step 1: Criar `scripts/test-integration-podman.sh`**

```bash
#!/usr/bin/env bash
set -euo pipefail

COMPOSE_FILE="podman-compose.integration.yml"
cleanup() {
  podman compose -f "$COMPOSE_FILE" down -v >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[integration] subindo Postgres/Redis/WireMock via Podman..."
podman compose -f "$COMPOSE_FILE" up -d --wait

export INTEGRATION_EXTERNAL_SERVICES=true
export NODE_ENV=integration-test
export DATABASE_URL="postgresql://postgres:postgres@localhost:5433/auth_integration?schema=public"
export REDIS_URL="redis://localhost:6380"
export BILLING_SERVICE_URL="http://localhost:8088"
export JWT_SECRET="integration-jwt-secret-0123456789abcdef"
export SERVICE_TOKEN="integration-service-token-0123456789"
export CORS_ORIGIN="*"
export EXPORT_DIR="$(pwd)/tmp/integration-exports"

echo "[integration] aplicando migracoes Prisma..."
npx prisma migrate deploy

echo "[integration] rodando Jest (integração)..."
npx jest --config jest.integration.config.js --runInBand "$@"
```

- [ ] **Step 2: Criar `scripts/test-integration-podman.cmd` (Windows)**

```bat
@echo off
setlocal
set COMPOSE_FILE=podman-compose.integration.yml

podman compose -f %COMPOSE_FILE% up -d --wait || goto :down

set INTEGRATION_EXTERNAL_SERVICES=true
set NODE_ENV=integration-test
set DATABASE_URL=postgresql://postgres:postgres@localhost:5433/auth_integration?schema=public
set REDIS_URL=redis://localhost:6380
set BILLING_SERVICE_URL=http://localhost:8088
set JWT_SECRET=integration-jwt-secret-0123456789abcdef
set SERVICE_TOKEN=integration-service-token-0123456789
set CORS_ORIGIN=*
set EXPORT_DIR=%CD%\tmp\integration-exports

call npx prisma migrate deploy
call npx jest --config jest.integration.config.js --runInBand %*
set EXITCODE=%ERRORLEVEL%

:down
podman compose -f %COMPOSE_FILE% down -v
exit /b %EXITCODE%
```

- [ ] **Step 3: Adicionar npm scripts**

No `package.json`, em `scripts`, adicionar (mantendo os existentes):

```json
    "test:integration": "bash scripts/test-integration-podman.sh",
    "test:integration:ci": "jest --config jest.integration.config.js --runInBand"
```

- [ ] **Step 4: Commit**

```bash
git add scripts/test-integration-podman.sh scripts/test-integration-podman.cmd package.json
git commit -m "test(integration): add podman runner scripts and npm tasks"
```

---

## Task 6: Helper de runtime de integração

**Files:**
- Create: `src/test/integration/helpers/runtime.ts`

- [ ] **Step 1: Criar `src/test/integration/helpers/runtime.ts`**

```ts
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { registerBillingSnapshotStub } from './wiremock';

type IntegrationRuntime = {
  app: FastifyInstance;
  prisma: PrismaClient;
};

let runtime: IntegrationRuntime | null = null;

export async function startIntegrationRuntime(): Promise<IntegrationRuntime> {
  if (runtime) return runtime;

  if (process.env.INTEGRATION_EXTERNAL_SERVICES !== 'true') {
    throw new Error(
      'Integration runtime requer INTEGRATION_EXTERNAL_SERVICES=true. Use `npm run test:integration`.',
    );
  }

  // Stub padrão do billing-service: plano PRO (discrimina do fallback FREE).
  await registerBillingSnapshotStub(process.env.BILLING_SERVICE_URL!, {
    planType: 'PRO',
    effectivePlanType: 'PRO',
    status: 'ACTIVE',
    features: [
      { featureKey: 'transactions_per_month', limit: null },
      { featureKey: 'budgets_active', limit: null },
    ],
  });

  jest.resetModules();
  const [{ app }, { prisma }] = await Promise.all([
    import('../../../app'),
    import('../../../lib/prisma'),
  ]);

  await app.ready();
  runtime = { app, prisma };
  return runtime;
}

export async function resetIntegrationDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction([
    prisma.dataExportRequest.deleteMany(),
    prisma.consentLog.deleteMany(),
    prisma.userConsent.deleteMany(),
    prisma.refreshToken.deleteMany(),
    prisma.profile.deleteMany(),
    prisma.user.deleteMany(),
  ]);

  try {
    const { redis } = await import('../../../lib/redis');
    await redis.flushdb();
  } catch {
    // Redis pode não estar inicializado se o app falhou ao importar.
  }
}

export async function stopIntegrationRuntime(): Promise<void> {
  if (!runtime) return;
  const { app, prisma } = runtime;
  runtime = null;

  try {
    const { redis } = await import('../../../lib/redis');
    redis.disconnect();
  } catch {
    // ignore
  }

  await prisma.$disconnect();
  await app.close();
}
```

- [ ] **Step 2: Commit (após Task 7, que cria o módulo importado `wiremock`)**

> Este arquivo importa `./wiremock`; commitar junto na Task 7.

---

## Task 7: Helper de stubs WireMock

**Files:**
- Create: `src/test/integration/helpers/wiremock.ts`

- [ ] **Step 1: Criar `src/test/integration/helpers/wiremock.ts`**

```ts
export type BillingSnapshotStub = {
  planType: 'FREE' | 'PRO' | 'FAMILY';
  effectivePlanType: 'FREE' | 'PRO' | 'FAMILY';
  status: 'ACTIVE' | 'TRIAL';
  features: Array<{ featureKey: string; limit: number | null }>;
};

async function waitForWiremock(baseUrl: string, attempts = 30): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${baseUrl}/__admin/mappings`);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`WireMock não respondeu em ${baseUrl} após ${attempts} tentativas`);
}

export async function resetWiremock(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);
  await fetch(`${baseUrl}/__admin/mappings`, { method: 'DELETE' });
}

export async function registerBillingSnapshotStub(
  baseUrl: string,
  snapshot: BillingSnapshotStub,
): Promise<void> {
  await waitForWiremock(baseUrl);

  const response = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      request: {
        method: 'GET',
        urlPathPattern: '/internal/subscriptions/[^/]+/features',
      },
      response: {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        jsonBody: {
          userId: 'integration-user',
          ...snapshot,
          generatedAt: new Date().toISOString(),
        },
      },
    }),
  });

  if (!response.ok) {
    throw new Error(`WireMock mapping falhou: ${response.status} ${await response.text()}`);
  }
}
```

- [ ] **Step 2: Commit (runtime + wiremock juntos)**

```bash
git add src/test/integration/helpers/runtime.ts src/test/integration/helpers/wiremock.ts
git commit -m "test(integration): add runtime and wiremock helpers"
```

---

## Task 8: Helper de autenticação

**Files:**
- Create: `src/test/integration/helpers/auth.ts`

- [ ] **Step 1: Criar `src/test/integration/helpers/auth.ts`**

```ts
import type { FastifyInstance } from 'fastify';

let counter = 0;

export function uniqueEmail(prefix = 'user'): string {
  counter += 1;
  return `${prefix}+${Date.now()}-${counter}@integration.test`;
}

export type RegisteredUser = {
  userId: string;
  email: string;
  password: string;
  token: string;
  refreshToken: string;
};

export async function registerUser(
  app: FastifyInstance,
  overrides: Partial<{ email: string; password: string }> = {},
): Promise<RegisteredUser> {
  const email = overrides.email ?? uniqueEmail();
  const password = overrides.password ?? 'senha-integração-123';

  const response = await app.inject({
    method: 'POST',
    url: '/auth/register',
    payload: {
      email,
      password,
      currency: 'BRL',
      termsAcceptedAt: new Date().toISOString(),
      termsVersion: 'v1',
    },
  });

  if (response.statusCode !== 201) {
    throw new Error(`registerUser falhou: ${response.statusCode} ${response.body}`);
  }

  const body = response.json() as { userId: string; token: string; refreshToken: string };
  return { userId: body.userId, email, password, token: body.token, refreshToken: body.refreshToken };
}

export function authHeader(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}
```

- [ ] **Step 2: Commit**

```bash
git add src/test/integration/helpers/auth.ts
git commit -m "test(integration): add auth helper"
```

---

## Task 9: Jornada — smoke + ciclo de autenticação

**Files:**
- Create: `src/test/integration/auth-lifecycle.test.ts`

- [ ] **Step 1: Escrever o teste de jornada**

```ts
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, uniqueEmail, authHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: smoke do harness', () => {
  it('GET /health responde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok' });
  });

  it('registra múltiplos usuários sem rate limit (allowList em integração)', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await app.inject({
        method: 'POST',
        url: '/auth/register',
        payload: { email: uniqueEmail(), password: 'senha-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
      });
      expect(res.statusCode).toBe(201);
    }
  });
});

describe('Jornada: cadastro e login', () => {
  it('cadastra novo usuário e persiste no banco', async () => {
    const email = uniqueEmail();
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email, password: 'senha-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ message: 'Registration successful' });

    const dbUser = await prisma.user.findUnique({ where: { email } });
    expect(dbUser).not.toBeNull();
  });

  it('rejeita cadastro com e-mail duplicado (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { email: user.email, password: 'outra-123', currency: 'BRL', termsAcceptedAt: new Date().toISOString() },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'User already exists.' });
  });

  it('faz login com sucesso e retorna tokens', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toHaveProperty('token');
    expect(res.json()).toHaveProperty('refreshToken');
  });

  it('rejeita login com senha incorreta (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'errada' },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ message: 'Invalid credentials.' });
  });
});

describe('Jornada: rotação de refresh token e logout', () => {
  it('renova tokens e invalida o refresh token antigo', async () => {
    const user = await registerUser(app);

    const refreshed = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const newRefresh = refreshed.json().refreshToken as string;
    expect(newRefresh).not.toBe(user.refreshToken);

    const reuseOld = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(reuseOld.statusCode).toBe(401);
  });

  it('logout revoga o refresh token', async () => {
    const user = await registerUser(app);

    const logout = await app.inject({
      method: 'POST',
      url: '/auth/logout',
      payload: { refreshToken: user.refreshToken },
    });
    expect(logout.statusCode).toBe(204);

    const afterLogout = await app.inject({
      method: 'POST',
      url: '/auth/refresh',
      payload: { refreshToken: user.refreshToken },
    });
    expect(afterLogout.statusCode).toBe(401);
  });
});
```

- [ ] **Step 2: Rodar a suíte de integração (valida todo o harness)**

Run: `npm run test:integration -- auth-lifecycle`
Expected: Podman sobe, migrações aplicam, **todos os testes de `auth-lifecycle.test.ts` PASS**, Podman é derrubado no final.

- [ ] **Step 3: Commit**

```bash
git add src/test/integration/auth-lifecycle.test.ts
git commit -m "test(integration): auth lifecycle journeys (register/login/refresh/logout)"
```

---

## Task 10: Jornada — /me com plano (billing stubado) e perfil

**Files:**
- Create: `src/test/integration/me-and-profile.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: /me com currentPlan do billing (stub)', () => {
  it('retorna o usuário com currentPlan vindo do billing-service stubado (PRO)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({ method: 'GET', url: '/auth/me', headers: authHeader(user.token) });

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body).toMatchObject({ email: user.email });
    // PRO confirma que o billing real (stub) foi consultado, não o fallback FREE.
    expect(body.currentPlan.effectivePlanType).toBe('PRO');
    expect(body.currentPlan.planName).toBe('Pro');
  });

  it('bloqueia /me sem token (401)', async () => {
    const res = await app.inject({ method: 'GET', url: '/auth/me' });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toMatchObject({ message: 'Unauthorized' });
  });
});

describe('Jornada: atualização de perfil e senha', () => {
  it('atualiza o displayName do perfil', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'PUT',
      url: '/auth/me',
      headers: authHeader(user.token),
      payload: { displayName: 'Nome Atualizado' },
    });
    expect(res.statusCode).toBe(200);

    const profile = await prisma.profile.findUnique({ where: { userId: user.userId } });
    expect(profile?.displayName).toBe('Nome Atualizado');
  });

  it('troca a senha e permite login com a nova senha', async () => {
    const user = await registerUser(app);

    const change = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeader(user.token),
      payload: { currentPassword: user.password, newPassword: 'nova-senha-123' },
    });
    expect(change.statusCode).toBe(204);

    const loginNew = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: 'nova-senha-123' },
    });
    expect(loginNew.statusCode).toBe(200);
  });

  it('rejeita troca de senha com senha atual incorreta (400)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'PUT',
      url: '/auth/password',
      headers: authHeader(user.token),
      payload: { currentPassword: 'errada', newPassword: 'nova-senha-123' },
    });
    expect(res.statusCode).toBe(400);
  });
});
```

- [ ] **Step 2: Rodar**

Run: `npm run test:integration -- me-and-profile`
Expected: PASS (todas as jornadas).

- [ ] **Step 3: Commit**

```bash
git add src/test/integration/me-and-profile.test.ts
git commit -m "test(integration): /me with billing-stub plan + profile/password journeys"
```

---

## Task 11: Jornada — LGPD (consentimentos, exportação, exclusão)

**Files:**
- Create: `src/test/integration/privacy-lgpd.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser, authHeader } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

async function waitForExportReady(token: string, exportId: string, attempts = 30) {
  for (let i = 0; i < attempts; i++) {
    const list = await app.inject({ method: 'GET', url: '/me/export/requests', headers: authHeader(token) });
    const item = (list.json() as Array<{ id: string; status: string }>).find((r) => r.id === exportId);
    if (item && item.status === 'ready') return item;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('Export não ficou pronto a tempo');
}

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: consentimentos LGPD', () => {
  it('retorna consentimentos padrão (todos false) e os atualiza com trilha de auditoria', async () => {
    const user = await registerUser(app);

    const initial = await app.inject({ method: 'GET', url: '/me/consents', headers: authHeader(user.token) });
    expect(initial.statusCode).toBe(200);
    expect(initial.json()).toMatchObject({ cookiesFunctional: false, aiProcessing: false });

    const update = await app.inject({
      method: 'POST',
      url: '/me/consents',
      headers: authHeader(user.token),
      payload: { aiProcessing: true, cookiesAnalytics: true },
    });
    expect(update.statusCode).toBe(200);
    expect(update.json()).toMatchObject({ aiProcessing: true, cookiesAnalytics: true });

    const logs = await prisma.consentLog.count({ where: { userId: user.userId } });
    expect(logs).toBeGreaterThanOrEqual(1);
  });
});

describe('Jornada: exportação de dados', () => {
  it('cria, processa e disponibiliza o download da exportação', async () => {
    const user = await registerUser(app);

    const create = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(create.statusCode).toBe(201);
    const exportId = create.json().id as string;
    expect(create.json()).toMatchObject({ status: 'pending' });

    await waitForExportReady(user.token, exportId);

    const download = await app.inject({
      method: 'GET',
      url: `/me/export/download/${exportId}`,
      headers: authHeader(user.token),
    });
    expect(download.statusCode).toBe(200);
    expect(download.headers['content-type']).toContain('application/gzip');
  });

  it('aplica rate limit de uma exportação por 24h (429 na segunda)', async () => {
    const user = await registerUser(app);
    const first = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(first.statusCode).toBe(201);

    const second = await app.inject({ method: 'POST', url: '/me/export', headers: authHeader(user.token) });
    expect(second.statusCode).toBe(429);
  });
});

describe('Jornada: exclusão de conta (LGPD)', () => {
  it('faz soft-delete, revoga refresh tokens e bloqueia login posterior', async () => {
    const user = await registerUser(app);

    const del = await app.inject({ method: 'DELETE', url: '/me', headers: authHeader(user.token) });
    expect(del.statusCode).toBe(204);

    const dbUser = await prisma.user.findUnique({ where: { id: user.userId } });
    expect(dbUser?.deletedAt).not.toBeNull();

    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: user.email, password: user.password },
    });
    expect(login.statusCode).toBe(400);
  });
});
```

> **Nota:** o rate limit de exportação (429) é de lógica de negócio (`checkExportRateLimit` no banco), **não** do `@fastify/rate-limit` — portanto continua ativo em integração. Por isso esse teste é válido.

- [ ] **Step 2: Rodar**

Run: `npm run test:integration -- privacy-lgpd`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add src/test/integration/privacy-lgpd.test.ts
git commit -m "test(integration): LGPD journeys (consents/export/account deletion)"
```

---

## Task 12: Jornada — endpoints internos (service-to-service)

**Files:**
- Create: `src/test/integration/internal-endpoints.test.ts`

- [ ] **Step 1: Escrever o teste**

```ts
import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import { startIntegrationRuntime, resetIntegrationDatabase, stopIntegrationRuntime } from './helpers/runtime';
import { registerUser } from './helpers/auth';

let app: FastifyInstance;
let prisma: PrismaClient;

const serviceHeader = { 'x-service-token': process.env.SERVICE_TOKEN ?? 'integration-service-token-0123456789' };

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
});

describe('Jornada: endpoints internos com service token', () => {
  it('busca usuário por e-mail com token de serviço válido', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'GET',
      url: `/internal/users/by-email?email=${encodeURIComponent(user.email)}`,
      headers: serviceHeader,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ id: user.userId, email: user.email });
  });

  it('rejeita sem token de serviço (401)', async () => {
    const user = await registerUser(app);
    const res = await app.inject({
      method: 'GET',
      url: `/internal/users/by-email?email=${encodeURIComponent(user.email)}`,
    });
    expect(res.statusCode).toBe(401);
  });

  it('busca usuário por id e seus consentimentos', async () => {
    const user = await registerUser(app);

    const byId = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}`, headers: serviceHeader });
    expect(byId.statusCode).toBe(200);
    expect(byId.json()).toMatchObject({ id: user.userId });

    const consent = await app.inject({ method: 'GET', url: `/internal/users/${user.userId}/consent`, headers: serviceHeader });
    expect(consent.statusCode).toBe(200);
    expect(consent.json()).toMatchObject({ userId: user.userId });
    expect(consent.json()).toHaveProperty('consents');
  });
});
```

- [ ] **Step 2: Rodar a suíte completa de integração**

Run: `npm run test:integration`
Expected: **todos os arquivos de integração PASS**, Podman derrubado ao final.

- [ ] **Step 3: Commit**

```bash
git add src/test/integration/internal-endpoints.test.ts
git commit -m "test(integration): internal service-to-service endpoint journeys"
```

---

## Task 13: Catálogo de jornadas e verificação final

**Files:**
- Create: `docs/superpowers/specs/integration-journeys-auth-service.md` (na raiz do repositório de specs do monorepo: `c:\Users\mario\projetos\financas\docs\...`)

- [ ] **Step 1: Criar o catálogo vivo**

```markdown
# Catálogo de Jornadas de Integração — auth-service

Meta: ≥60% das jornadas automatizadas. Status: ✅ automatizada · ⏳ pendente.

| # | Jornada | Status | Arquivo |
|---|---|---|---|
| 1 | Cadastro de novo usuário (sucesso) | ✅ | auth-lifecycle.test.ts |
| 2 | Cadastro com e-mail duplicado (400) | ✅ | auth-lifecycle.test.ts |
| 3 | Login com sucesso | ✅ | auth-lifecycle.test.ts |
| 4 | Login com senha incorreta (400) | ✅ | auth-lifecycle.test.ts |
| 5 | Rotação de refresh token + reuso inválido | ✅ | auth-lifecycle.test.ts |
| 6 | Logout revoga refresh token | ✅ | auth-lifecycle.test.ts |
| 7 | /me com currentPlan do billing (stub PRO) | ✅ | me-and-profile.test.ts |
| 8 | /me sem token (401) | ✅ | me-and-profile.test.ts |
| 9 | Atualizar perfil (displayName) | ✅ | me-and-profile.test.ts |
| 10 | Trocar senha + login com nova senha | ✅ | me-and-profile.test.ts |
| 11 | Consentimentos LGPD (ler + atualizar + log) | ✅ | privacy-lgpd.test.ts |
| 12 | Exportação de dados (criar→processar→baixar) | ✅ | privacy-lgpd.test.ts |
| 13 | Rate limit de exportação (429) | ✅ | privacy-lgpd.test.ts |
| 14 | Exclusão de conta (LGPD) | ✅ | privacy-lgpd.test.ts |
| 15 | Endpoints internos (service token + 401) | ✅ | internal-endpoints.test.ts |
| 16 | Upload de avatar (multipart) | ⏳ | — |

**Automatizadas: 15/16 = 94%** (meta ≥60% atingida).
```

- [ ] **Step 2: Verificação final da suíte**

Run: `npm run test:integration`
Expected: todos os testes de integração PASS; exit 0.

- [ ] **Step 3: Confirmar que a suíte unitária permanece intacta**

Run: `npm run test:coverage`
Expected: PASS, thresholds de 90% mantidos (integração não interfere).

- [ ] **Step 4: Commit final**

```bash
git add docs ; cd ..  # docs do catálogo ficam no monorepo (não versionado na raiz); commitar o que estiver no repo do serviço
cd auth-service
git add -A
git commit -m "test(integration): journey catalog + finalize auth-service integration pilot"
```

> Se o catálogo (em `../docs`) não fizer parte do repo git do `auth-service`, mantenha-o apenas salvo em disco (decisão do usuário: não mexer em git da raiz).

---

## Critérios de aceite (piloto)

1. `npm run test:integration` no `auth-service` sobe Podman, roda e derruba, **exit 0**.
2. ≥8/16 jornadas automatizadas e verdes (plano entrega 15/16 = 94%).
3. Catálogo `integration-journeys-auth-service.md` preenchido.
4. `npm run test:coverage` (unitário) permanece verde.
5. Harness (`helpers/*`, `jest.integration.config.js`, compose, scripts) reutilizável para replicar nos outros 5 serviços.

## Self-review (preenchido pelo autor do plano)

- **Cobertura do spec:** harness por serviço ✅ (Tasks 3-8); jornadas ≥60% ✅ (Tasks 9-12, 15/16); medição via catálogo ✅ (Task 13); runtime Podman/external-services ✅ (Tasks 4-6); riscos (rate limit, Windows, migrações) ✅ (Tasks 1, 5, 6).
- **Placeholders:** nenhum — todos os arquivos têm conteúdo completo.
- **Consistência de tipos/nomes:** `startIntegrationRuntime`/`resetIntegrationDatabase`/`stopIntegrationRuntime`, `registerBillingSnapshotStub`, `registerUser`/`authHeader`/`uniqueEmail` usados de forma idêntica em helpers e testes.
- **Escopo:** focado no piloto `auth-service`; replicação nos outros 5 é trabalho subsequente (cada um vira seu próprio plano a partir deste template).
```
