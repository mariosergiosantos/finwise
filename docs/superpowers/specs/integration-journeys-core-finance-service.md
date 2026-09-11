# Catálogo de Jornadas de Integração — core-finance-service

- **Data:** 2026-05-29
- **Harness:** replicado de `auth-service`/`billing-service` (Podman + Postgres/Redis reais + WireMock para os três vizinhos HTTP)
- **Execução:** `npm run test:integration` (sobe/derruba Podman) ou `npm run test:integration:ci` (containers já de pé)
- **Vizinhos stubados (todos na mesma base URL do WireMock — porta 8088):**
  - `billing-service` — `GET /internal/subscriptions/:userId/features` → snapshot de assinatura. Controla os feature-gates (`ai_categorization`, `invoice_parsing`, `advanced_analytics`) e os limites (`transactions_per_month`, `budgets_active`). Cacheado no Redis por 300s pelo `BillingFeatureGateClient` (por isso o reset dá `flushdb`).
  - `auth-service` — `GET /internal/users/:userId/consent` → consentimento; usado em `/invoices/parse` (`checkAiConsent`).
  - `ai-service` — `POST /internal/categorize` e `POST /internal/extract` → categorização/extração de transações no upload e parse de fatura.
- **Autenticação:**
  - Rotas de usuário: JWT Bearer assinado com `JWT_SECRET` (`app.jwt.sign({ sub: userId })`; o `verifyJWT` lê `decoded.id || decoded.sub` e os controllers usam `request.user.sub`).
  - Rotas internas/admin (`/internal/admin/categories/*`, `/internal/sync/*`): header `x-service-token`.
- **Portas:** Postgres 5433, Redis 6380, WireMock 8088. DB `core_finance_integration`. Execução sequencial (mesmas portas dos vizinhos).

## Resumo

**Jornadas catalogadas: 17 | Automatizadas: 13 | Cobertura: 76% (meta ≥60% ✅)**

Distribuídas em 6 suites (40 casos de teste no total):
`transactions.test.ts`, `budgets.test.ts`, `categories.test.ts`, `imported-files.test.ts`, `internal-admin.test.ts`, `invoices-analytics.test.ts`.

## Catálogo

| # | Jornada | Toca vizinho? | Status | Suite |
|---|---|---|---|---|
| 1 | Transações: criar com resolução de categoria + persistência (PRO, sem limite) | billing | ✅ | transactions |
| 2 | Transações: gate de limite mensal → 402 ao exceder `transactions_per_month` | billing | ✅ | transactions |
| 3 | Transações: listar com paginação + filtro por tipo | — | ✅ | transactions |
| 4 | Transações: summary (totais + breakdown por categoria) e stats (burn rate) | — | ✅ | transactions |
| 5 | Transações: analytics (lista p/ gráficos) | — | ✅ | transactions |
| 6 | Transações: atualizar (404 cross-user) e excluir (204) | — | ✅ | transactions |
| 7 | Transações: criação em lote (bulk) com gate de `remaining` → 402 | billing | ✅ | transactions |
| 8 | Transações: gate `ai_categorization` no `/upload` → 402 sem o plano | billing | ✅ | transactions |
| 9 | Orçamentos: list/upsert (criar e atualizar mesma chave) | billing | ✅ | budgets |
| 10 | Orçamentos: gate `budgets_active` → 402 ao exceder limite | billing | ✅ | budgets |
| 11 | Orçamentos: excluir (204) e 404 para inexistente; 401 sem JWT | billing | ✅ | budgets |
| 12 | Categorias: árvore (sistema + custom do usuário) | — | ✅ | categories |
| 13 | Categorias: CRUD custom (criar/atualizar/excluir) + 403 sistema + 409 em uso | — | ✅ | categories |
| 14 | Categorias: visibilidade de categorias de sistema (ocultar → refletir; 404) | — | ✅ | categories |
| 15 | Arquivos importados: registrar/listar/excluir + cascata de transações + 404 cross-user | — | ✅ | imported-files |
| 16 | Admin interno (service token): CRUD de categorias de sistema + 409 com filhos + 401 sem token | service token | ✅ | internal-admin |
| 17 | Faturas/Analytics: gate `invoice_parsing` (402), consentimento IA (403), parse CSV ponta-a-ponta (auth+ai stub), gate `advanced_analytics` (402/200) e overview | billing + auth + ai | ✅ | invoices-analytics |

> Observação: cada "jornada" agrega vários casos relacionados (caminho feliz + negativos). A suite `invoices-analytics` toca os três vizinhos ao mesmo tempo (billing gate → auth consent → ai categorize).

## Jornadas não automatizadas (fora do escopo deste lote)

| Jornada | Motivo |
|---|---|
| Upload `/transactions/upload` ponta-a-ponta (extração via ai-service + persistência) | O caminho feliz depende do `pdf-parse`/parser determinístico + dois endpoints de IA encadeados; o gate (`ai_categorization`) está coberto. O fluxo interno é exercido pelos testes unitários do `transaction.service`. |
| Sync interno `GET /internal/sync/analytics-context` (consumido pelo ai-service para insights) | Endpoint utilitário read-only; a lógica (`buildInsightsContext`) é coberta por unit tests do `analytics.service`. |
| Insights financeiros (`generate/getFinancialInsights`) via ai-service | Endpoints de IA opcionais com fallback para array vazio; cobertos por unit tests do `ai-service.client`. |
| Demais views de analytics (financial-rule, subscriptions/SaaS hunter, budget-variance, budget-spending) | Mesmo gate e padrão da `/analytics/summary` e `/analytics/overview` já automatizadas; lógica coberta por unit tests do `analytics.service`. |

## Notas de implementação

- `jest.integration.config.js` usa `isolatedModules: true` (transpile-only) seguindo o billing-service: importar o `app` inteiro expõe divergências de tipo pré-existentes no código-fonte que não são exercidas pela suíte unitária. Não altera runtime nem código de produção. Também zera `setupFilesAfterEnv` (o script de integração injeta as env vars reais via shell em vez do `jest.setup.ts`).
- `jest.config.js` (unitário) ganhou `testPathIgnorePatterns` para `src/test/integration/` — `npm test` continua verde e NÃO coleta os testes de integração.
- `app.ts`: a única mudança de produção é `allowList: env.NODE_ENV === 'integration-test' ? () => true : undefined` no rate-limit, para não bloquear a suíte (o `/transactions/upload` tem rate limit por rota).
- `resetIntegrationDatabase` limpa em ordem FK-safe: `budget → transaction → userCategoryVisibility → importedFile → category`, e dá `redis.flushdb()` (essencial: o snapshot de billing é cacheado por usuário).
- Helpers de stub do WireMock: `stubBillingFeatures` (com `proFeatures()`/`freeFeatures()`), `stubAuthConsent`, `stubAiCategorize`, `stubAiExtract`. Cada teste programa o gate/limite que precisa.
- Categorias de sistema não vêm semeadas pela migration; `seedSystemCategories` cria a árvore mínima (Alimentacao/Restaurantes + Outros/Não Classificado de fallback) usada pelos fluxos de transação.
