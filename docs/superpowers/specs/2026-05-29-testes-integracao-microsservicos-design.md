# Testes de Integração por Jornadas — Microsserviços (Design)

- **Data:** 2026-05-29
- **Autor:** sessão Claude Code (brainstorming)
- **Status:** aprovado para virar plano de implementação
- **Piloto:** `auth-service` → replicar para `billing-service`, `core-finance-service`, `wealth-service`, `admin-service`, `ai-service`
- **Fora de escopo:** monolito `backend/` (já possui suíte de integração); jornadas via Redis Streams/workers no piloto

## 1. Objetivo

Levar os 6 microsserviços backend a ter **testes de integração por jornadas de usuário**, com a meta de **≥60% das jornadas de cada serviço automatizadas ponta a ponta**. "Jornada" = fluxo de negócio observável (ex.: cadastro → login → `/me` com plano), exercitado contra **Postgres e Redis reais** via `app.inject()` do Fastify, com **serviços vizinhos stubados** (WireMock).

A métrica de sucesso é **jornadas automatizadas ÷ jornadas catalogadas ≥ 0,60**, medida por um catálogo vivo por serviço. Cobertura de código de integração é informativa (não-gated).

## 2. Decisões (fixadas no brainstorming)

| Tema | Decisão |
|---|---|
| Meta | ~60% das **jornadas de usuário** automatizadas ponta a ponta, por serviço |
| Topologia | **Isolado + stubs**: cada serviço sobe sozinho com Postgres/Redis reais; vizinhos stubados via WireMock |
| Runtime de containers | **Podman**, via modo `INTEGRATION_EXTERNAL_SERVICES=true` (espelha o padrão do monolito) |
| Sequenciamento | **Piloto** em `auth-service` → replicar nos outros 5 |
| Estrutura | **Harness por serviço** (Abordagem A), espelhando `backend/src/test/integration/` |

## 3. Padrão de referência (monolito)

O `backend/` já tem o padrão que vamos replicar:
- `backend/jest.integration.config.js` — estende o `jest.config`, `testMatch` em `src/test/integration/**`, `testTimeout: 180000`, `maxWorkers: 1`, `forceExit: true`, `coverageThreshold: undefined`.
- `backend/src/test/integration/helpers/containers.ts` — `startIntegrationRuntime()` com dois modos: Testcontainers (default) e `INTEGRATION_EXTERNAL_SERVICES=true` (serviços externos, p.ex. Podman). Roda `prisma migrate deploy`, faz seed, importa `app`/`prisma` reais e `app.ready()`. Também `resetIntegrationDatabase()` e `stopIntegrationRuntime()`.
- `backend/scripts/test-integration-podman.sh` — fluxo oficial Podman.
- Skills `backend/.claude/skills/integration-runtime*` e `testing-workflow/integration-tests.md`.

> Para os microsserviços usaremos **somente o caminho external-services (Podman)**, sem a dependência de Testcontainers, para reduzir atrito no ambiente do usuário.

## 4. Arquitetura do harness (por serviço)

Arquivos adicionados a cada serviço:

```
<service>/
  jest.integration.config.js
  podman-compose.integration.yml
  scripts/
    test-integration-podman.sh
    test-integration-podman.cmd        # wrapper Windows
  src/test/integration/
    helpers/
      runtime.ts                       # start/reset/stop do runtime real
      wiremock.ts                      # registra mappings dos vizinhos
      auth.ts                          # cria usuário autenticado + JWT p/ app.inject
    <journey>.test.ts                  # 1 arquivo por grupo de jornadas
```

### 4.1 `jest.integration.config.js`
Estende o `jest.config.js` do serviço com:
- `testMatch: ['<rootDir>/src/test/integration/**/*.test.ts']`
- `testTimeout: 180000`, `maxWorkers: 1`, `forceExit: true`
- `setupFilesAfterEnv`/`setupFiles` reaproveitando o do serviço quando houver
- `coverageDirectory: 'coverage/integration'`, `coverageThreshold: undefined`
- excluir `src/test/**` do `collectCoverageFrom`

### 4.2 `helpers/runtime.ts` (contrato)
- `startIntegrationRuntime()`:
  - exige `INTEGRATION_EXTERNAL_SERVICES=true` e lê do env: `DATABASE_URL`, `REDIS_URL`, URLs de stub dos vizinhos (ex.: `BILLING_SERVICE_URL`), além dos segredos de teste (`JWT_SECRET`, `SERVICE_TOKEN`, etc.).
  - roda `prisma migrate deploy` (com wrapper Windows `npx.cmd`).
  - registra mappings no WireMock dos vizinhos necessários.
  - `jest.resetModules()`, importa o `app` e o `prisma` reais, faz seed mínimo, `app.ready()`.
  - retorna `{ app, prisma }`.
- `resetIntegrationDatabase(prisma)`: limpa as tabelas do serviço entre testes (ordem respeitando FKs).
- `stopIntegrationRuntime()`: desconecta Redis/Prisma e `app.close()`.

### 4.3 `helpers/wiremock.ts`
- `stubBillingSnapshot(snapshot)`, `stubAuthConsent(...)`, etc. — `POST /__admin/mappings` no WireMock para cada endpoint de vizinho que a jornada toca. URLs dos vizinhos apontam para o WireMock.

### 4.4 `helpers/auth.ts`
- `registerAndLogin(app, overrides?)` → executa o fluxo real de cadastro/login e devolve `{ userId, accessToken, refreshToken }`.
- `authHeader(token)` → `{ authorization: 'Bearer <token>' }` para `app.inject()`.

### 4.5 Podman
- `podman-compose.integration.yml`: serviços `postgres:16-alpine`, `redis:7-alpine`, `wiremock/wiremock:3.9.2` com portas dinâmicas/healthchecks.
- `scripts/test-integration-podman.(sh|cmd)`: sobe os containers, exporta `INTEGRATION_EXTERNAL_SERVICES=true` + URLs, roda `jest --config jest.integration.config.js`, e derruba no final (trap/cleanup).
- npm scripts: `test:integration` (local, sobe/derruba Podman) e `test:integration:ci` (assume serviços já de pé).

## 5. Catálogo de jornadas — piloto `auth-service`

Fonte de verdade do "% automatizado": `docs/superpowers/specs/integration-journeys-auth-service.md` (criado na implementação). Cada item terá status ✅/⏳.

| # | Jornada | Toca vizinho? |
|---|---|---|
| 1 | Cadastro de novo usuário (sucesso, emite refresh token) | — |
| 2 | Cadastro com e-mail duplicado → 409 | — |
| 3 | Login com sucesso (emite access+refresh) | — |
| 4 | Login inválido / conta deletada | — |
| 5 | Rotação de refresh token (sucesso + token inválido/revogado) | — |
| 6 | Logout / revogação de refresh token | — |
| 7 | `GET /me` retorna usuário + `currentPlan` | billing (stub) |
| 8 | Atualizar perfil / trocar senha / upload de avatar | — |
| 9 | Consentimentos LGPD: ler e atualizar (com log) | — |
| 10 | Exportação de dados: criar → processar → baixar (+ rate limit) | — |
| 11 | Exclusão de conta (deletedAt, purge agendado, tokens revogados) | — |
| 12 | Endpoints internos service-to-service (com service token) | — |
| 13 | Hooks de auth: rota protegida sem/with JWT inválido → 401 | — |

**Total: 13 jornadas. Meta ≥60% ⇒ ≥8 automatizadas.** Prioridade: 1–7, 9, 11, 13 (núcleo de identidade + LGPD essencial).

## 6. Fluxo de execução

```
npm run test:integration
  └─ scripts/test-integration-podman → podman up (pg, redis, wiremock)
       └─ export INTEGRATION_EXTERNAL_SERVICES=true + DATABASE_URL/REDIS_URL/stubs
            └─ prisma migrate deploy → seed → jest --config jest.integration.config.js
                 └─ app.inject() contra Postgres/Redis reais; vizinhos via WireMock
       └─ podman down (cleanup mesmo em falha)
```

## 7. Replicação pós-piloto

Mesmo template, ajustando os **stubs de vizinhos** e o **catálogo de jornadas** por serviço:

| Serviço | Vizinhos a stubar (WireMock) | Exemplos de jornadas |
|---|---|---|
| billing-service | auth | criar/editar plano, assinar, aplicar cupom, snapshot interno |
| core-finance-service | billing, auth, ai | criar transação (gate de plano), analytics, orçamento, importar arquivo |
| wealth-service | (poucos/none) | criar investimento, financiamento, pagar parcela |
| admin-service | billing, core, auth | login admin, gerir planos/promoções, categorias padrão, auditoria |
| ai-service | core | categorizar lote, insights (IA stubada) |

Cada serviço terá seu catálogo `integration-journeys-<service>.md` com meta ≥60%.

## 8. Riscos e mitigações

- **Windows + Podman:** fornecer wrappers `.sh` e `.cmd`; usar `npx.cmd`/`npm.cmd`; portas dinâmicas para evitar conflito.
- **Migrações Prisma por serviço:** confirmar presença de `prisma/migrations` em cada serviço antes de `migrate deploy`.
- **Vizinhos via HTTP apenas:** Redis Streams/workers (ex.: billing-events) ficam fora do piloto; jornadas HTTP primeiro.
- **Flakiness:** `maxWorkers: 1`, `resetIntegrationDatabase` entre testes, healthchecks de container antes de migrar.
- **Não conflitar com unit tests:** integração isolada em `jest.integration.config.js` e `npm run test:integration`; `npm test` continua só unitário.

## 9. Critérios de aceite (piloto)

1. `cd auth-service && npm run test:integration` sobe Podman, roda e derruba, **exit 0**.
2. ≥8/13 jornadas do catálogo automatizadas e verdes.
3. Catálogo `integration-journeys-auth-service.md` preenchido com status.
4. Harness reutilizável documentado para replicação.
5. `npm test` (unitário) permanece intacto e verde.
