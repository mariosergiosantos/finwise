# Design — Integração de Serviços (Fase 2 + Fase 3)

**Data:** 2026-05-24  
**Escopo:** Integração `core-finance-service` ↔ `ai-service`, consumers `billing.plan_updated`, nginx gateway  
**Restrição:** `backend/` (monolito) não deve ser alterado — fonte da verdade para rollback  

---

## Contexto

O monolito `backend/` permanece ativo como fonte da verdade. Os microserviços já existentes são:
- `auth-service` (porta 3001) — identidade, JWT, consentimentos LGPD
- `billing-service` (porta 3003) — planos, assinaturas, cupons
- `core-finance-service` (porta 3002) — transações, categorias, orçamentos, faturas
- `ai-service` (porta 3004) — categorização IA, insights, cache de empresas *(criado nesta sprint)*
- `wealth-service` (porta 3005) — investimentos, financiamentos

Gaps identificados:
1. `core-finance-service` ainda chama `TransactionAIService` localmente (IA acoplada)
2. Nenhum serviço consome `billing.plan_updated` para invalidar caches locais
3. O gateway nginx existe, mas opera em modo hibrido: rotas migradas vao para microservicos e o restante ainda faz fallback para o monolito

---

## Bloco A — `core-finance-service` → `ai-service` (HTTP síncrono)

### Decisões

- **Padrão de comunicação:** HTTP síncrono com timeout 15s (hybrid approach aprovado)
- **Resiliência:** fail-open silencioso — se ai-service indisponível, todas as transações retornam `categoryName='Outros'` sem erro para o usuário
- **Extraction:** `extractTransactionsFromText` também migra para ai-service via `POST /internal/extract`

### Arquivos

**`core-finance-service/src/lib/ai-service.client.ts`** — novo
```
AiServiceClient:
  categorize(userId, transactions, categories) → CategorizedResult[]
    POST /internal/categorize  (x-service-token)
    timeout: 15s
    on error: return transactions.map(t => ({ ...t, categoryName: 'Outros', confidence: 0 }))

  extractTransactions(text) → ExtractedTransaction[]
    POST /internal/extract  (x-service-token)
    timeout: 15s
    on error: return []
```

**`core-finance-service/src/config/env.ts`** — modificar
- Adicionar: `AI_SERVICE_URL: z.string().url().default('http://localhost:3004')`

**`core-finance-service/src/modules/transactions/transaction.service.ts`** — modificar
- Substituir `this.aiService.extractTransactionsFromText(text)` por `aiServiceClient.extractTransactions(text)`
- Substituir `this.aiService.categorizeTransactionsBatch(...)` por `aiServiceClient.categorize(...)`
- Remover import de `TransactionAIService` do `TransactionService` (a classe não é deletada)

**`ai-service/src/modules/categorization/categorization.controller.ts`** — modificar
- Adicionar handler `extractHandler` para `POST /internal/extract`

**`ai-service/src/modules/categorization/categorization.routes.ts`** — modificar
- Registrar rota `POST /internal/extract`

### Contrato do novo endpoint `POST /internal/extract`

```
Request:  { text: string }
Response: { transactions: Array<{ description: string; amount: number; date?: string }> }
Auth:     x-service-token
```

### Invariantes
- `TransactionAIService` permanece em `core-finance-service` (não deletar — serve como fallback até dual-write completo)
- Testes existentes de `TransactionService` continuam passando (mocks de `aiService` permanecem funcionais porque o objeto ainda existe)

---

## Bloco B — Consumer `billing.plan_updated` no `core-finance-service`

### Comportamento

Quando `billing.plan_updated` é publicado (pelo `billing-service` ou `admin-service`), o `core-finance-service` deve invalidar seu cache Redis de features do usuário afetado, fazendo a próxima consulta de feature gate ir ao `billing-service` em vez de retornar dado stale.

### Arquivos

**`core-finance-service/src/workers/billing-events.worker.ts`** — novo
```
Stream:         billing.plan_updated
Consumer group: core-finance-billing-events
Consumer name:  core-finance-worker-{pid}
Block:          5000ms
Action:         billingFeatureGateClient.invalidateCache(userId)
Resilência:     MKSTREAM na criação, recovery de NOGROUP no loop
```

**`core-finance-service/src/server.ts`** — modificar
- Iniciar `startBillingEventsWorker()` após `app.listen()` (só se `NODE_ENV !== 'test'`)

---

## Bloco C — Consumer `billing.plan_updated` no `auth-service`

### Motivação

O `auth-service` gera JWTs com claim `planType` derivado de `getCurrentPlanInfo()`, que lê `billingPrisma` a cada geração de token. Adicionar um cache Redis (TTL 2min) reduz a carga no `billing_db` e torna o consumer útil: quando o plano muda, o cache é invalidado e o próximo token já reflete o novo plano.

### Arquivos

**`auth-service/src/lib/plan-cache.ts`** — novo
```
Chave Redis:  auth:plan:{userId}
TTL:          120s (2 minutos)
Funções:
  getPlanFromCache(userId) → CurrentPlanInfo | null
  setPlanInCache(userId, plan) → void
  invalidatePlanCache(userId) → void
```

**`auth-service/src/modules/auth/current-plan.ts`** — modificar
- Antes de chamar `billingPrisma.userSubscription.findUnique`, tentar `getPlanFromCache(userId)`
- Se cache hit: retornar diretamente
- Se cache miss: buscar no DB, chamar `setPlanInCache(userId, result)`, retornar
- Assinatura de `getCurrentPlanInfo(userId)` permanece idêntica

**`auth-service/src/workers/billing-events.worker.ts`** — novo
```
Stream:         billing.plan_updated
Consumer group: auth-service-billing-events
Consumer name:  auth-worker-{pid}
Block:          5000ms
Action:         invalidatePlanCache(userId)
Resilência:     MKSTREAM, recovery de NOGROUP
```

**`auth-service/src/server.ts`** — modificar
- Iniciar `startBillingEventsWorker()` após `app.listen()` (só se `NODE_ENV !== 'test'`)

---

## Bloco D — nginx Gateway

### Porta

**9000** — gateway publico HTTP em modo hibrido

### Arquivos

**`nginx/nginx.conf`**
```nginx
upstream auth        { server auth-service:3001; }
upstream billing     { server billing-service:3003; }
upstream core        { server core-finance-service:3002; }
upstream wealth      { server wealth-service:3005; }

server {
  listen 80;

  location /health { return 200 '{"status":"ok"}'; }

  location /auth/         { proxy_pass http://auth; }
  location /me/           { proxy_pass http://auth; }
  location /plans         { proxy_pass http://billing; }
  location /subscriptions/{ proxy_pass http://billing; }
  location /transactions/ { proxy_pass http://core; }
  location /categories/   { proxy_pass http://core; }
  location /budgets/      { proxy_pass http://core; }
  location /invoices/     { proxy_pass http://core; }
  location /analytics/    { proxy_pass http://core; }
  location /imported-files/{ proxy_pass http://core; }
  location /investments/  { proxy_pass http://wealth; }
  location /financings/   { proxy_pass http://wealth; }
  location /institutions/ { proxy_pass http://wealth; }
}
```
Headers padrão: `proxy_set_header Host`, `X-Real-IP`, `X-Forwarded-For`

**`nginx/docker-compose.yml`**
- Serviço `nginx`, imagem `nginx:1.27-alpine`
- Porta `9000:80`
- Rede `finwise_net` (external)
- Mount: `./nginx.conf:/etc/nginx/local-templates/default.conf.template:ro`
- O template eh renderizado no startup com o nameserver real do container
- Depende de todos os upstreams (soft dependency via `depends_on`)

**Nota:** `admin-service` não aparece no nginx (ADR-002 — rede isolada, porta 4001 direto).

---

## Testes

- **Bloco A:** Testes unitários do `AiServiceClient` (mock fetch) e atualização do mock em `transaction.service.test.ts` se houver (verificar se existe)
- **Bloco B:** Teste unitário do worker de billing events no core-finance-service
- **Bloco C:** Teste unitário do `plan-cache.ts` + mock em `current-plan.test.ts`
- **Bloco D:** Sem testes automatizados de nginx (verificacao manual de smoke test: `GET /health -> 200`, rota de microservico indisponivel -> `502`, rota nao migrada -> fallback para o monolito)

---

## Mudanças no MIGRATION.md

Ao final da implementação, marcar como `[x]`:
- `[ ] Comunicação assíncrona core → ai-service para categorização`
- `[ ] Consumidores de billing.plan_updated em auth-service e core-finance-service`

Adicionar nota sobre nginx e porta 9000.

---

## O que NÃO está em escopo

- Migração de dados: `TransactionCache` e `CompanyIntelligence` do `core_db` para `ai_db` (dual-write é etapa separada)
- Remover módulos do monolito `backend/`
- Desativar handlers do monolito
- TLS/HTTPS no nginx
- Smoke tests end-to-end com banco real
