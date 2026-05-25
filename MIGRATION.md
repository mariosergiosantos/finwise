# FinWise Hub — Migration Tracker

Arquivo de acompanhamento da migração do monolito Fastify para microserviços por domínio.
Snapshot atualizado em `24/05/2026` com base no estado real do monorepo.

---

## Fase 0 — Preparação e Admin Service ✅ CONCLUÍDA

- [x] Criar `MIGRATION.md`
- [x] Migração Prisma: `Promotion`, `Coupon`, `CouponRedemption` (migration `20260523000000`)
- [x] Renomear `modules/subscriptions` → `modules/billing` (código antigo mantido no monolito para rollback)
- [x] Abstrair `check-feature` com `FeatureGate` (`src/lib/feature-gate.interface.ts`)
- [x] Criar `admin-service/` com Fastify 5 + Prisma 7 + `admin_db`
- [x] Schema `AdminUser`, `AdminAuditLog`
- [x] Cliente Prisma separado para `billing_db`
- [x] Endpoints `/admin/auth/*`
- [x] Endpoints `/admin/plans/*`
- [x] Endpoints `/admin/promotions/*`
- [x] Endpoints `/admin/coupons/*`
- [x] Endpoint `/admin/users/:id/subscription/override`
- [x] Publicação Redis Streams `billing.plan_updated` após override
- [x] `logAdminAction()` nas mutações administrativas
- [x] Docker com `admin_net` isolada
- [ ] Smoke tests Fase 0 com banco real

> Localização: `C:\Users\mario\projetos\financas\admin-service\`

---

## Fase 1 — wealth-service 🟡 PARCIALMENTE CONCLUÍDA

- [x] Criar `wealth-service/` (Fastify 5 + Prisma 7 + `wealth_db`)
- [x] Schema Prisma: `Investment`, `Financing`, `Institution`, `InstitutionProduct`
- [x] Runtime/config Prisma do serviço independente (`prisma.config.ts` + `DATABASE_URL`)
- [x] Módulos: `investments`, `financings`, `institutions`
- [x] Validar JWT localmente sem dependência de outro serviço
- [ ] Dual-write no monolito (janela de migração de dados)
- [x] nginx: rotear `/investments/*`, `/financings/*`, `/institutions/*` → `wealth-service:3005`
- [ ] Desativar handlers equivalentes no monolito
- [ ] Smoke tests Fase 1 com stack completo

> Localização: `C:\Users\mario\projetos\financas\wealth-service\`
> Status técnico: scaffold concluído, módulos implementados, build/test artifacts presentes.

---

## Fase 2 — auth-service + billing-service 🟡 EM ANDAMENTO

- [x] Criar `auth-service/` (`auth_db`)
- [x] Claim `planType` no JWT access token do `auth-service`
- [x] Criar `billing-service/` (`billing_db`)
- [x] Endpoint `GET /internal/subscriptions/:userId/features`
- [x] Cache Redis de 5 min no `billing-service` para snapshot de subscription/features
- [x] Consolidar regras centrais de plano atual em `auth-service` + `billing-service`
- [x] Publicação Redis Streams `billing.plan_updated` no `billing-service`
- [x] Consumidores de `billing.plan_updated` em `auth-service` e `core-finance-service`
- [x] Trocar o `check-feature` do monolito para HTTP `billing-service`
- [ ] Migração de dados com dual-write
- [x] nginx: `/auth/*`, `/me/*` → `auth-service`; `/plans/*`, `/subscriptions/*` → `billing-service`
- [ ] Remover módulos `auth/` e `billing/` do monolito
- [ ] Smoke tests Fase 2

> Localizações:
> `C:\Users\mario\projetos\financas\auth-service\`
> `C:\Users\mario\projetos\financas\billing-service\`

---

## Fase 3 — core-finance-service + ai-service 🟡 EM ANDAMENTO

- [x] Criar `ai-service/` (`ai_db`) com worker Redis Streams `ai.categorization_requests`
- [x] Schema Prisma: `TransactionCache`, `CompanyIntelligence`, `AiInsight`, `FinancialInsight` no `ai_db`
- [x] Worker Redis Streams `ai.categorization_requests` com consumer group
- [x] Worker Redis Streams `ai.insights_requests` com consumer group
- [x] Endpoint síncrono `POST /internal/categorize` (service-to-service)
- [x] Endpoint síncrono `POST /internal/insights` (service-to-service)
- [x] Verificação de consentimento `aiProcessing` via `auth-service` (fail-open)
- [x] Verificação de feature gate `AI_CATEGORIZATION` via `billing-service` (fail-open)
- [x] Cache em camadas: TransactionCache (exact/similar) + CompanyIntelligence + batch IA
- [x] Fallback CNAE para categorizações de baixa confiança
- [x] `npm run build` e `npm test` (27 testes) passando
- [x] Docker Compose com rede `finwise_net`
- [x] Criar `core-finance-service/` (`core_db`)
- [x] Portar domínios `categories`, `budgets`, `imported-files`
- [x] Portar domínios `transactions`, `invoices`, `analytics`
- [x] Portar suporte de IA/cache/log necessário ao estado transitório do `core-finance-service`
- [x] Consumir `billing-service` por HTTP para feature gates no `core-finance-service`
- [x] Consultar consentimento no `auth-service` para fluxo de IA em invoices
- [x] Comunicação assíncrona core → `ai-service` para categorização (integrar core-finance-service com os streams do ai-service)
- [x] nginx gateway porta 9000 criado (`nginx/docker-compose.yml` + `nginx/nginx.conf`)
- [x] Separar persistências de IA hoje temporariamente mantidas no `core-finance-service` (`AiInsight`, `CompanyIntelligence`, `TransactionCache`) — migrar para `ai_db`
- [ ] Migração de dados com dual-write
- [x] nginx: todos os domínios financeiros → `core-finance-service`
- [ ] Desativar monolito após validação com smoke tests
- [ ] Estado final: 6 serviços user-facing + `admin-service` + nginx

> Localizações:
> `C:\Users\mario\projetos\financas\core-finance-service\`
> `C:\Users\mario\projetos\financas\ai-service\`
> Status técnico ai-service: scaffold completo, build e 27 testes unitários passando (24/05/2026).
> Status técnico (24/05/2026): integração core→ai-service via HTTP síncrono implementada; consumers `billing.plan_updated` ativos em `auth-service` e `core-finance-service`; persistências de IA do `core-finance-service` migradas para `ai_db`; `FinancialInsight` adicionado ao `ai_db`; nginx gateway criado na porta 9000.

---

## Referência de Portas

| Serviço | Porta | Banco |
|---|---|---|
| nginx (gateway) | 9000 | — |
| auth-service | 3001 | auth_db |
| billing-service | 3003 | billing_db |
| core-finance-service | 3002 | core_db |
| ai-service | 3004 | ai_db |
| wealth-service | 3005 | wealth_db |
| admin-service | 4001 | admin_db + billing_db (restrito) |

---

## ADRs Vigentes

| # | Decisão | Status |
|---|---|---|
| ADR-001 | Banco por serviço | Vigente |
| ADR-002 | `ADMIN_JWT_SECRET` separado | ✅ Implementado |
| ADR-003 | Feature gates com cache Redis 5 min no consumidor | 🟡 Parcial: `billing-service` + `core-finance-service`; monolito ainda pendente |
| ADR-004 | `admin-service` acessa `billing_db` diretamente (role restrito) | ✅ Implementado |
| ADR-005 | Redis Streams (não Kafka/BullMQ) | 🟡 Parcial: publish implementado em `admin-service` e `billing-service` |
| ADR-006 | `wealth-service` extraído primeiro | 🟡 Parcial: serviço criado, roteamento/migração ainda pendentes |
| ADR-007 | Promoções no `billing_db` (não `admin_db`) | ✅ Implementado |

---

## Observações

- O monolito em `backend/` ainda permanece como fonte ativa para produção e rollback.
- Nesta data, a migração está além de scaffold: `wealth-service`, `auth-service`, `billing-service` e `core-finance-service` já existem como projetos independentes.
- O principal gap atual não é mais criação de serviço, e sim roteamento, migração de dados, eventos/consumidores e smoke tests end-to-end.
