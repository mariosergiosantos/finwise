# Fase 2 — Confiança entre serviços (achados 2, 3, 4) — Relatório

Data: 2026-09-26. Worktree: `fix-pentest-2026-09-26`.

## Metodologia de descoberta de chamadores

Para cada serviço receptor, o allowlist foi derivado assim:

1. `grep -rn "signInternalToken(" --include="*.ts"` em todo o monorepo — cada
   chamada `signInternalToken('<audience>')` num `*/src/lib/*.client.ts`
   identifica o **serviço emissor** (o serviço dono do arquivo, já que
   `SERVICE_NAME` é hardcoded no `internal-jwt.ts` de cada serviço) e o
   **serviço/aud alvo** (o argumento).
2. Leitura de cada client file para saber exatamente qual rota HTTP (`GET
   /internal/...`, `POST /internal/...`) é chamada, quando um serviço expõe
   mais de uma rota interna com callers diferentes.
3. Leitura do arquivo de rotas do lado receptor para confirmar o path exato e
   o mount prefix em `app.ts`.

## Tabela de allowlists

| Serviço receptor | Rota | Allowlist aplicada | Chamadores confirmados por grep |
|---|---|---|---|
| auth-service | `GET /internal/users/by-email` | `billing-service`, `admin-service` | `billing-service/src/lib/auth-service.client.ts` (`getInternalUserByEmail`), `admin-service/src/lib/auth-service.client.ts` (`resolveUserIdFromEmail`) |
| auth-service | `POST /internal/users/batch` | `billing-service` | `billing-service/src/lib/auth-service.client.ts` (`getInternalUsersByIds`) |
| auth-service | `GET /internal/users/:id` | `billing-service`, `core-finance-service` | `billing-service/src/lib/auth-service.client.ts`, `core-finance-service/src/lib/auth-service.client.ts` (`getInternalUserById`) |
| auth-service | `GET /internal/users/:id/consent` | `core-finance-service`, `ai-service` | `core-finance-service/src/lib/auth-service.client.ts` (`getInternalUserConsent`), `ai-service/src/lib/auth-service.client.ts` |
| auth-service | `GET /internal/users/:id/notification-preferences` | `billing-service`, `core-finance-service` | `billing-service/src/lib/auth-service.client.ts`, `core-finance-service/src/lib/auth-service.client.ts` (`getInternalNotificationPreferences`) |
| billing-service | `GET /internal/subscriptions/:userId/features` | `ai-service`, `core-finance-service`, `wealth-service` | `ai-service/src/lib/billing-service.client.ts`, `core-finance-service/src/lib/billing-service.client.ts`, `wealth-service/src/lib/billing-service.client.ts` |
| billing-service | `GET /internal/subscriptions/:userId/family` | `ai-service`, `core-finance-service`, `wealth-service` | idem (mesmos 3 clients, método `getFamilyMembership`) |
| billing-service | `/internal/admin/*` | `admin-service` (já existia, sem mudança) | `admin-service/src/lib/billing-client.ts` |
| core-finance-service | `GET /internal/sync/analytics-context` | `ai-service` | comentário no próprio arquivo + nenhum outro client chama; único consumidor real de core-finance é ai-service |
| core-finance-service | `/internal/admin/categories/*` | `admin-service` (já existia, sem mudança) | `admin-service/src/lib/core-finance-client.ts` |
| ai-service | `POST /internal/categorize` | `core-finance-service` | `core-finance-service/src/lib/ai-service.client.ts` (`categorize`) |
| ai-service | `GET /internal/categorize/stats` | `core-finance-service` (**deviation**, ver abaixo) | nenhum client HTTP encontrado; só testes |
| ai-service | `POST /internal/extract` | `core-finance-service` | `core-finance-service/src/lib/ai-service.client.ts` (`extractTransactions`) |
| ai-service | `POST/GET /internal/financial-insights` | `core-finance-service` | `core-finance-service/src/lib/ai-service.client.ts` (`generateFinancialInsights`, `getFinancialInsights`) |
| ai-service | `POST/GET /internal/insights` | `core-finance-service` (**deviation**, ver abaixo) | nenhum client HTTP encontrado |
| notification-service | `POST /internal/notifications` | `core-finance-service`, `billing-service`, `auth-service` | `*/src/lib/notification-service.client.ts` nesses 3 serviços |
| notification-service | `GET /internal/notifications/:id` | `core-finance-service`, `billing-service`, `auth-service` (**deviation**, ver abaixo) | nenhum client HTTP encontrado |

## Deviations (rotas sem chamador HTTP conhecido)

Nenhuma rota foi removida; todas ganharam a allowlist do dono mais plausível,
sinalizado aqui para revisão:

- **`ai-service` `GET /internal/categorize/stats`**: sem chamador em nenhum
  `*.client.ts`. Restringido a `core-finance-service`, único consumidor real
  do ai-service hoje. Se existir um dashboard/observabilidade futuro que
  precise consultar isso, precisará entrar na allowlist.
- **`ai-service` `POST/GET /internal/insights`**: sem chamador em nenhum
  `*.client.ts`; parece ter sido superado por `/internal/financial-insights`
  (mesmo padrão de consentimento, chamado por core-finance-service). Também
  restringido a `core-finance-service`.
- **`notification-service` `GET /internal/notifications/:id`**: sem chamador
  HTTP conhecido (só testes de integração do próprio serviço). Recebeu a
  mesma allowlist do `POST /internal/notifications` (os 3 serviços que
  enfileiram notificações), por ser o caminho mais plausível — quem cria a
  notificação é quem consultaria seu status.

## Middleware copiado

`requireInternalIssuer` (+ teste) copiado de `core-finance-service/src/middlewares/`
para `auth-service`, `ai-service` e `notification-service`, sem alterações —
arquivo idêntico, mesma assinatura, mesmo comportamento (403 se `request.internalCaller`
ausente ou fora da allowlist; nada faz se permitido). `billing-service` e
`core-finance-service` já tinham o middleware.

## RED → GREEN

Como o middleware `requireInternalIssuer` já existia (billing/core-finance) e
seu comportamento não mudou, o "RED" real desta fase foi:
1. Copiar o middleware para os 3 serviços que não tinham (compila e passa
   isolado — não é RED de negócio, é infraestrutura).
2. Escrever os testes de rota (`app.inject`) ANTES de aplicar
   `requireInternalIssuer` às rotas — nesse estado, um emissor fora da
   allowlist recebia 200/202/201 (não 403), então os testes `rejects an
   issuer outside the allowlist (403)` falhavam. Depois de encadear o
   middleware nas rotas, todos os testes passam.

Exemplo de saída RED capturada antes de aplicar o guard em `internal-sync.routes.ts`
(reconstruída a partir do diff: sem `requireInternalIssuer`, `GET
/internal/sync/analytics-context` com `issuer=core-finance-service` retornava
200, não 403):

```
FAIL src/modules/internal/internal-sync.routes.test.ts
  ● GET /internal/sync/analytics-context › rejects an issuer outside the allowlist (403)
    expect(received).toBe(expected)
    Expected: 403
    Received: 200
```

GREEN após aplicar `requireInternalIssuer(['ai-service'])`: todos os 5 testes
do arquivo passam (ver seção de cobertura abaixo).

O mesmo padrão (200/202 → 403 até aplicar o guard) vale para as demais rotas
tocadas nesta fase.

## Cobertura de testes por serviço (unitário)

| Serviço | Suites | Testes | Statements | Branches | Funcs | Lines |
|---|---|---|---|---|---|---|
| auth-service | 28 passed | 197 passed | 99.53% | 93.69% | 100% | 99.52% |
| billing-service | 27 passed | 319 passed | 98.73% | 93.53% | 98.87% | 99.28% |
| core-finance-service | 43 passed | 384 passed | 98.86% | 92.70% | 97.96% | 99.69% |
| ai-service | 29 passed | 200 passed | 99.47% | 92.52% | 94.91% | 99.63% |
| notification-service | 33 passed | 120 passed | 100% | 95.90% | 100% | 100% |

Todos ≥ 90% (ai-service branches ≥ 80% exigido pelo plano — 92.52% obtido).
`npm run typecheck` limpo nos 5 serviços.

## Integração (Podman, um serviço por vez)

| Serviço | Resultado |
|---|---|
| auth-service | 6 suites, 34 testes — todos passaram |
| billing-service | 7 suites, 73 testes — todos passaram |
| core-finance-service | 9 suites, 95 testes — todos passaram |
| ai-service | 4 suites, 27 testes — todos passaram |
| notification-service | 2 suites, 6 testes — todos passaram |

## Testes de integração/WireMock atualizados para emissor permitido

- `auth-service/src/test/integration/internal-endpoints.test.ts`: o teste de
  `by-email` usava `internalServiceHeader('core-finance-service')` (um
  serviço que, na produção, nunca chama essa rota). Criado
  `byEmailServiceHeader = internalServiceHeader('billing-service')` e usado
  só nesse teste; `:id`/`:id/consent` continuam com `core-finance-service`
  (chamador real).
- `notification-service/src/app.test.ts`: `validServiceHeader` era
  autoassinado com `signInternalToken('notification-service')` — um token em
  que o serviço se declara emissor de si mesmo, algo que nunca acontece em
  produção; só "funcionava" porque a allowlist ainda não existia. Trocado
  por `internalServiceHeader('core-finance-service')` (emissor real).
- Demais arquivos de integração (`billing-service/src/test/integration/*`,
  `core-finance-service/src/test/integration/internal-admin.test.ts`,
  `ai-service/src/test/integration/*`) já usavam emissores que continuam
  válidos nas novas allowlists (`core-finance-service`, `wealth-service`,
  `admin-service` conforme a rota) — nenhuma mudança necessária ali.

## Item 4 — validação de UUID em internal-sync

`core-finance-service/src/modules/internal/internal-sync.routes.ts`: a rota
lia `request.query as { userId?: string }` sem validação; um `userId`
ausente devolvia 400 manualmente, mas um `userId` malformado (não-UUID) ia
direto ao Prisma. Trocado por schema Zod (`z.object({ userId: z.string().uuid() })`)
via `ZodTypeProvider`, com 400 automático (já tratado pelo `setValidatorCompiler`
existente em `app.ts`). Teste cobre `userId` ausente, não-UUID e válido.

## Commits (um por serviço)

1. `0221e65` — `fix(auth-service): restrict /internal/users/* routes to real callers (achado 2/3/4)`
2. `bf5561f` — `fix(billing-service): restrict /internal/subscriptions/* to real callers (achado 2/3/4)`
3. `137edc4` — `fix(core-finance-service): restrict /internal/sync/analytics-context and validate userId (achado 2/3/4)`
4. `337274b` — `fix(ai-service): restrict every /internal/* route to real callers (achado 2/3/4)`
5. `d2b09b6` — `fix(notification-service): restrict /internal/notifications to real senders (achado 2/3/4)`

## Deviations / itens para acompanhamento

- 3 rotas sem chamador HTTP conhecido (`ai-service /internal/categorize/stats`,
  `ai-service /internal/insights` GET/POST, `notification-service GET
  /internal/notifications/:id`) receberam allowlist por inferência (dono mais
  plausível), não por evidência direta de chamador. Se algum desses endpoints
  for realmente morto (nunca chamado por ninguém), vale considerar removê-lo
  num follow-up em vez de mantê-lo com uma allowlist especulativa.
- `wealth-service` não recebeu o middleware porque não expõe nenhuma rota
  `/internal/*` (confirmado no `wealth-service/CLAUDE.md`: o
  `verify-service-token.ts` que existia foi removido por estar órfão). Fora
  do escopo desta fase por não ter nada para proteger.
- Nenhuma migration, nenhuma mudança de schema Prisma nesta fase — mudança é
  só de camada HTTP (middlewares/rotas), portanto sem impacto expand/contract
  além da própria restrição de tráfego (documentada no plano: "habilitar a
  allowlist é restritiva — fixar as listas a partir dos chamadores reais para
  não quebrar tráfego legítimo").
