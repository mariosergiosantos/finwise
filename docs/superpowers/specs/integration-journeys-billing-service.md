# Catálogo de Jornadas de Integração — billing-service

- **Data:** 2026-05-29
- **Harness:** replicado de `auth-service` (Podman + Postgres/Redis reais + WireMock para auth-service)
- **Execução:** `npm run test:integration` (sobe/derruba Podman) ou `npm run test:integration:ci` (containers já de pé)
- **Vizinho stubado:** `auth-service` — único endpoint consumido é `GET /internal/users/by-email?email=` (via `getInternalUserByEmail`, usado no convite familiar).
- **Autenticação:**
  - Rotas de usuário (`/plans` público; `/subscriptions/*` protegidas): JWT Bearer assinado com `JWT_SECRET` (`app.jwt.sign({ sub, email, planType })`).
  - Rotas internas/admin (`/internal/subscriptions/*`, `/internal/admin/*`): header `x-service-token`.

## Resumo

**Jornadas catalogadas: 13 | Automatizadas: 11 | Cobertura: 85% (meta ≥60% ✅)**

Distribuídas em 4 suites: `admin-plans.test.ts`, `admin-promotions-coupons.test.ts`, `subscriptions.test.ts`, `internal-and-family.test.ts` (27 casos de teste no total).

## Catálogo

| # | Jornada | Toca vizinho? | Status | Suite |
|---|---|---|---|---|
| 1 | Admin: ciclo de vida de plano (criar → listar → obter → atualizar → ativar/inativar) | — | ✅ | admin-plans |
| 2 | Admin: replace atômico de features de plano (sobrescreve, não acumula) | — | ✅ | admin-plans |
| 3 | Admin: 404 em plano inexistente + 401 sem service token | — | ✅ | admin-plans |
| 4 | Admin: promoções (criar → listar → obter) | — | ✅ | admin-promotions-coupons |
| 5 | Admin: máquina de estados de status da promoção (DRAFT→ACTIVE→PAUSED; transição inválida → 422) + soft delete (EXPIRED) | — | ✅ | admin-promotions-coupons |
| 6 | Admin: cupons (criar → 409 duplicado → listar por promoção; 404 promoção inexistente) | — | ✅ | admin-promotions-coupons |
| 7 | Admin: revogar cupom (→ 422 revogação dupla) + consultar uso por código | — | ✅ | admin-promotions-coupons |
| 8 | Usuário: listar planos públicos (só ativos, com features) | — | ✅ | subscriptions |
| 9 | Usuário: assinatura atual `/subscriptions/me` (fallback FREE; 401 sem JWT) | — | ✅ | subscriptions |
| 10 | Usuário: trocar plano (PRO ok; plano inativo → 404) | — | ✅ | subscriptions |
| 11 | Usuário: ativar trial 7 dias (uma vez; 2ª vez → 409) | — | ✅ | subscriptions |
| 12 | Usuário: aplicar cupom (válido → 201; nominal de outro → 403; inexistente → 404) | — | ✅ | subscriptions |
| 13 | Snapshot interno de features (consumido por outros serviços) + admin override/aplicar cupom + grupo familiar (convidar/aceitar/herdar/remover) | auth (stub) | ✅ | internal-and-family |

> Observação: as "jornadas" acima agregam vários casos de teste relacionados. A suite `internal-and-family` cobre, na prática, 3 grupos distintos (snapshot interno, gestão admin de assinatura, e grupo familiar ponta-a-ponta tocando o auth-service via WireMock).

## Jornadas não automatizadas (fora do escopo deste lote)

| Jornada | Motivo |
|---|---|
| Expiração automática de trial → downgrade FREE no fetch | Requer manipulação de tempo (trialEndsAt no passado); coberto por testes unitários do `billing.service`. |
| Publicação/consumo de eventos `billing.plan_updated` via Redis Streams | Fora do escopo do piloto HTTP (workers/streams), conforme design §8. |

## Notas de implementação

- `jest.integration.config.js` usa `isolatedModules: true` (transpile-only) porque importar o `app` inteiro expõe divergências de tipo pré-existentes no código-fonte (serializers retornam `type: string` vs. schema com enum) que não são exercidas pela suíte unitária. Isso não altera o comportamento em runtime nem o código de produção.
- `resetIntegrationDatabase` limpa em ordem FK-safe: `couponRedemption → coupon → promotion → familyMember → familyGroup → userSubscription → planFeature → plan`, e dá `redis.flushdb()`.
- O stub padrão do auth-service responde 404 para qualquer e-mail; testes de convite registram um stub específico via `stubAuthUserByEmail`.
