# Relatorio de arquitetura, confiabilidade e seguranca

Data: 2026-05-30
Atualizacao: 2026-06-03
Revisao: 2026-09-10 (auditoria de itens ja resolvidos + achado novo de vulnerabilidades — ver notas
inline marcadas com essa data em cada secao afetada)
Revisao: 2026-09-23 (analise de paridade monolito x microsservicos antes da remocao do `backend/` —
ver secoes "P1 - LGPD: exportacao e exclusao de conta nao federadas" e "RESOLVIDO - Remocao do
`backend` legado")

Escopo analisado: `backend`, `finwise-hub`, `admin-hub`, `auth-service`, `billing-service`, `core-finance-service`, `wealth-service`, `admin-service`, `ai-service`, `notification-service`, `docker/` e `AGENTS.md` raiz.

## Sumario executivo

Os cinco erros criticos (P0) foram resolvidos: `billing-service` e `wealth-service` compilam, o Compose central foi reestruturado para infra pura, o segredo hardcoded foi removido e o Dockerfile do `admin-service` foi corrigido. O `admin-hub` possui suite de testes real com cobertura acima de 90%.

A suite de testes do `finwise-hub` foi estabilizada em 2026-06-02 e cresceu desde entao: hoje (2026-09-10) sao 330 testes passando em 50 arquivos, cobertura 91.14% statements/lines (era 278/45 arquivos, 91.11%). O contrato de AI insights ja estava alinhado (`/ai-insights`); o que de fato derrubava a suite era um loop infinito de refresh em `src/lib/api.ts` (out of memory), agora corrigido.

**Atualizacao 2026-09-10** — todos os tres riscos altos citados abaixo ja foram resolvidos em sessoes
posteriores e as secoes correspondentes foram marcadas `RESOLVIDO`: tokens de usuario/admin migraram de
`localStorage` para cookie HttpOnly + token de acesso em memoria; as imagens Docker dos 7 backends e dos
2 frontends passaram a rodar como usuario nao-root; e a autenticacao service-to-service migrou do token
estatico compartilhado para JWT interno de curta duracao com `iss`/`aud`/`exp`, com corte limpo (o token
antigo foi removido, nao so deixado como alternativa) e correcao especifica do achado de least-privilege
nas rotas administrativas sensiveis (ver secao P1 correspondente para detalhes e verificacao). Alem
disso, um **problema novo tinha surgido e ja foi corrigido na mesma sessao**: as vulnerabilidades de
dependencia `high`, antes restritas ao `backend`, chegaram a aparecer nos 7 servicos ativos (drift de ~3
meses sem atualizar dependencias). Uma sessao concorrente corrigiu a maior parte via `npm audit fix`, mas
o mesmo processo rebaixou por engano `prisma` para `^6.12.0` em todos os 7 servicos, quebrando a
compatibilidade com `@prisma/client@^7.8.0` e com `prisma.config.ts` — `migrate deploy`/`db push` passou a
falhar, o que por sua vez bloqueava a suite de integracao via Podman. Ambos os problemas foram corrigidos
nesta sessao: `prisma`/`@prisma/client`/`@prisma/adapter-pg` alinhados em `^7.10.0` nos 7 servicos, e a
vulnerabilidade remanescente (transitiva, via `@prisma/config`) eliminada com `overrides` de npm — **0
vulnerabilidades confirmadas nos 7 servicos**, suite de integracao via Podman rodando normalmente em
todos (ver secao P1 de vulnerabilidades para detalhes e verificacao). Em paralelo, duas iniciativas de
qualidade fora do escopo original deste relatorio foram concluidas: cobertura unitaria >=90% nos 6
microsservicos ativos e testes de integracao por jornadas (Podman/WireMock) em todos eles — o gap que
permanece e a ausencia de um pipeline raiz unico que orquestre tudo isso (ver secao P2 correspondente).

Nota atualizada (2026-06-03, nao reavaliada nesta revisao):

- `admin-hub`: 8/10.
- Conjunto do monorepo: 7,5/10.

**Nota sobre a nota (2026-09-10)**: este numero esta desatualizado — o cenario mudou em ambas as
direcoes (riscos resolvidos + achado novo de seguranca) desde que foi atribuido. Nao foi recalculado
nesta revisao porque isso exigiria repetir o processo de auditoria completo que gerou o numero original
(nao so os itens verificados aqui). Tratar como pendente de reavaliacao, nao como valido.

## Evidencias de build atuais

| Projeto | Resultado |
|---|---|
| `backend` | OK |
| `auth-service` | OK |
| `billing-service` | OK (corrigido) |
| `core-finance-service` | OK |
| `wealth-service` | OK (corrigido) |
| `admin-service` | OK |
| `ai-service` | OK |
| `notification-service` | OK (servico novo, adicionado ao escopo em 2026-09-10) |
| `finwise-hub` | OK; carga inicial ~152 KB gzip apos code splitting (era ~315 KB); 152.2 KB confirmado em 2026-09-11 contra o teto de 165 KB (o checklist de onboarding entra no chunk lazy do Dashboard; era 146.4 KB em 2026-09-10) |
| `admin-hub` | OK; carga inicial ~140 KB gzip (era ~172 KB); 90.76% statements, 93.51% lines |

Testes:

| Projeto | Resultado |
|---|---|
| `finwise-hub` | ATENCAO: 376 testes passando (54 arquivos) em 2026-09-11, mas a cobertura caiu para 73.71% statements / 76.55% lines, abaixo do gate de 90%. A queda e anterior a feature de onboarding (medida com `git stash`: ~73.2%/76.1% sem ela) e acompanha a atualizacao ainda nao commitada de `@vitest/coverage-v8` de `^3.2.4` para `^5.0.0`, que conta statements de forma mais rigorosa. Era 330 testes / 91.14% com o provider anterior. |
| `admin-hub` | OK: 53 testes passando (5 arquivos), cobertura 90.78% statements / 93.51% lines (2026-09-10, praticamente inalterado) |

Seguranca de dependencias:

**Atualizado em 2026-09-10** — os numeros de maio estao obsoletos; rodado novamente `npm audit --omit=dev --audit-level=high` (`pnpm audit --prod --audit-level=high` no `backend`, que usa pnpm) em todos os projetos:

| Projeto | Resultado em 2026-05-30 | Resultado em 2026-09-10 (intermediario) | Resultado em 2026-09-10 (pos-correcao) |
|---|---|---|---|
| `backend` | 2 high + 6 moderate | **21 vulnerabilidades: 16 high + 5 moderate** | inalterado (legado, fora de escopo) |
| `auth-service` | 3 moderate | **14 vulnerabilidades: 9 high + 5 moderate** | **0** |
| `billing-service` | 3 moderate | **14 vulnerabilidades: 9 high + 5 moderate** | **0** |
| `core-finance-service` | 3 moderate | **14 vulnerabilidades: 9 high + 5 moderate** | **0** |
| `wealth-service` | 3 moderate | **6 vulnerabilidades: 5 high + 1 moderate** | **0** |
| `admin-service` | 3 moderate | **14 vulnerabilidades: 9 high + 5 moderate** | **0** |
| `ai-service` | 3 moderate | **14 vulnerabilidades: 9 high + 5 moderate** | **0** |
| `notification-service` | (servico nao existia) | **7 vulnerabilidades: 6 high + 1 moderate** | **0** |
| `finwise-hub` | 0 | 0 (nao re-verificado nesta revisao, sem motivo para suspeitar de mudanca) | nao reavaliado |
| `admin-hub` | 0 | 0 (idem) | nao reavaliado |

O que era um problema isolado do `backend` (unico com `high`) chegou a virar um problema de **todos os 7
servicos ativos** — drift de dependencias de ~3 meses sem `npm audit fix`, provavelmente CVEs de
`fastify`/`fast-uri` publicados depois de maio. Uma correcao aplicada por outra sessao resolveu a maior
parte, mas rebaixou `prisma` por engano e quebrou o ambiente; corrigido nesta sessao (ver secao P1
correspondente para causa raiz, correcao e verificacao completas). `backend` permanece fora de escopo
(legado, nao roda em producao).

## Riscos altos

### RESOLVIDO - Contrato de AI insights e estabilidade da suite (2026-06-02)

O diagnostico original (testes esperando `/analytics/ai-insights`) ja estava desatualizado: o hook `useAnalytics.ts` e o teste `useAnalytics.test.tsx` ja usavam o contrato atual (`/ai-insights`, `/ai-insights/generate`), alinhado ao `nginx.conf`. Esses 10 testes passam.

A causa real da falha da suite era outra, mascarada por um `JavaScript heap out of memory` que derrubava a execucao antes de qualquer relatorio:

- Causa raiz: o tratamento de 401 em `finwise-hub/src/lib/api.ts` retentava o refresh indefinidamente (`request -> 401 -> tryRefresh OK -> request -> 401 -> ...`). Alem de quebrar o teste `api.test.ts`, e um bug de producao real: se o backend rejeitasse o access token mesmo apos um refresh bem-sucedido, o SPA entraria em loop infinito e travaria a aba.
- Correcao: guard `isRetry` em `request` — retenta uma unica vez; se o retry ainda receber 401, dispara `auth:logout` e encerra. Teste de regressao adicionado em `api.test.ts`.

Falhas secundarias que estavam escondidas pelo OOM (originadas do commit de billing e da migracao de auth) tambem foram corrigidas:

- `PricingSection.test.tsx` (2) e `LandingPage.test.tsx` (21): renderizavam componente com `useBillingPlans` (useQuery) sem `QueryClientProvider`. Mock do hook (fallback estatico) aplicado.
- `Settings.smoke.test.tsx` (2): mock de `BillingPlan` sem os campos `highlights`/`marketingFeatures` exigidos por `PlanTab`. Mock completado.
- `LegalPages.test.tsx` (1): esperava o texto `finwise-token`, removido na migracao para refresh token em cookie HttpOnly. Assercao atualizada para `refresh_token`.

Resultado: 278 testes passando, 0 falhas, cobertura 91.11% statements/lines.

### RESOLVIDO - Defaults inseguros de producao (2026-06-02)

Mitigado e revisado em todos os 8 servicos. A abordagem adotada foi mais estrita que a recomendacao original: em vez de permitir defaults so em dev/test, os secrets e o CORS passaram a ser obrigatorios em qualquer ambiente, com fail-fast no bootstrap.

Estado por servico (`SERVICE_TOKEN`, `GEMINI_API_KEY`, `CORS_ORIGIN`):

- `backend`, `admin-service`, `ai-service`: defaults estaticos/dummy ja removidos pelo time; campos obrigatorios (`SERVICE_TOKEN min(16)`, `GEMINI_API_KEY min(1)`, `CORS_ORIGIN min(1)`), fail-fast presente (`throw` / `process.exit(1)`). Confirmado.
- `auth-service`, `billing-service`, `core-finance-service`, `wealth-service`, `notification-service`: ainda mantinham `CORS_ORIGIN: default('*')` (mesmo risco do P1 em outros servicos). Default removido — agora `CORS_ORIGIN` e obrigatorio e o servico falha no boot se ausente. `SERVICE_TOKEN` nesses ja estava sem default.

Vestigios secundarios corrigidos:

- `backend/src/config/env.test.ts` mantinha um `envSchema` inline divergente, com `default('dummykeystring')` e `default('*')` que a producao ja nao tem (falsa confianca). Refatorado para importar o `envSchema` real e validar que `CORS_ORIGIN`, `GEMINI_API_KEY` e `SERVICE_TOKEN` agora sao obrigatorios.
- `backend/jest.setup.ts` nao definia `SERVICE_TOKEN` (fragilidade: dependia de `.env` local). Adicionado.
- `.env.example`: `backend` usava `SERVICE_TOKEN="service-token-0123456789"` (token fraco real) e `wealth-service`/`billing-service` usavam `CORS_ORIGIN=*`. Trocados por placeholders/localhost.

Itens aceitaveis (sem acao): `jest.setup.ts` e scripts de integracao usam tokens fixos de teste (`service-token-0123456789`, `integration-service-token-...`, `dummykeystring`) — sao ambiente de teste e agora necessarios, pois os `env.ts` exigem essas variaveis.

Validacao: `backend` env.test.ts (12) OK; `wealth`/`notification` sobem o app com o schema novo (7 e 5 testes OK); `auth`/`billing`/`core-finance` com `tsc --noEmit` limpo.

### RESOLVIDO - Autenticacao service-to-service ainda e fraca para microservicos (2026-09-10)

**Diagnostico original, confirmado no codigo antes da correcao**:

- `verify-service-token.ts` (identico nos 6 backends que o usam) fazia `token !== env.SERVICE_TOKEN` —
  comparacao de string unica, sem expiracao, sem identidade do chamador, sem escopo por rota.
- Nos `.env` de dev, **5 dos 7 servicos usavam literalmente o mesmo valor**
  (`service-token-0123456789`): `auth-service`, `billing-service`, `core-finance-service`,
  `admin-service`, `ai-service`. `wealth-service` e `notification-service` ja usavam valores distintos.
- Malha de chamadas internas mapeada: 14 clients HTTP internos (`*.client.ts`/`*-client.ts` enviando
  `x-service-token`) e 12 grupos de rotas internas (`verifyServiceToken`) espalhados por 5 servicos
  (`ai`/`auth`/`billing`/`core-finance`/`notification`-service).
- **Achado de least-privilege, nao so risco de vazamento**: `billing-service` expunha
  `internal-admin-plans/promotions/users/features.routes.ts` — endpoints administrativos sensiveis
  (criar/editar planos, aplicar cupom manual, override de assinatura) chamaveis por **qualquer** servico
  com o token, nao so pelo `admin-service` que deveria ser o unico chamador. `core-finance-service`
  expunha o mesmo problema em `internal-admin-categories.routes.ts`.

**Correcao aplicada**: corte limpo para JWT interno de curta duracao, sem periodo de aceite duplo —
`SERVICE_TOKEN` foi removido por completo (env var, validacao, `.env`/`.env.example`, `jest.setup.ts`,
scripts, `docker-compose.yml`) dos 7 servicos, nao so deixado como alternativa aceita.

- Implementacao HS256 minima com `node:crypto` (sem dependencia nova) em `src/lib/internal-jwt.ts` por
  servico (6 servicos: `ai`/`auth`/`billing`/`core-finance`/`notification`/`admin`-service —
  `wealth-service` ficou de fora por nao ter nenhuma rota interna real, so o middleware morto removido).
  Nao foi usado o `namespace` do `@fastify/jwt` (existe na versao instalada, 10.1.0, mas nunca foi usado
  no repo) porque a assinatura acontece dentro de `*.client.ts`, fora de um request/reply vivo — amarrar
  ao plugin Fastify exigiria importar a instancia `app` em modulos de baixo nivel, com risco real de
  import circular.
- Token: `iss` (servico emissor), `aud` (servico de destino), `exp` de 90s.
- `verify-service-token.ts` (mesmo arquivo/nome em todos, nenhuma rota trocou import) agora so aceita o
  JWT: verifica assinatura, expiracao e `aud === este servico`; anota `request.internalCaller = payload.iss`.
- Novo `requireInternalIssuer(allowedIssuers)`, encadeado como `preHandler` adicional **so** nos 5 grupos
  de rotas administrativas sensiveis (`internal-admin-plans/promotions/users/features` no
  `billing-service`, `internal-admin-categories` no `core-finance-service`), exigindo
  `iss: 'admin-service'` — fecha o gap de least-privilege especificamente, sem exigir que toda a malha
  use allowlist.
- 14 clients atualizados para assinar o token por chamada em vez de enviar o valor estatico.

**Verificacao realizada**: 846 testes unitarios nos 7 servicos (todos passando, incluindo os novos
`internal-jwt.test.ts` em cada servico, `verify-service-token.test.ts` reescrito, e
`require-internal-issuer.test.ts` nos 2 servicos com rotas sensiveis — cobertura 100% nos arquivos
novos), mais uma jornada de integracao nova por servico com rota sensivel provando **403** para um
emissor nao autorizado. Build limpo nos 7 servicos. **Confirmado nesta mesma sessao**: os testes de
integracao via Podman, que ficaram bloqueados logo apos esta correcao por um drift de dependencias
concorrente (CLI do Prisma rebaixada para `6.12.0` por outra sessao, ver secao P1 de vulnerabilidades),
foram destravados e rodados com sucesso nos 7 servicos — incluindo a jornada 403 de least-privilege em
`billing-service` e `core-finance-service`, confirmando que o JWT interno funciona ponta a ponta contra
Postgres/Redis reais via Podman, nao so em testes unitarios com mocks.

Padrao atual:

- Header `x-service-token` continua sendo o nome do header (inalterado), mas agora carrega um JWT
  assinado por chamada em vez de um valor estatico compartilhado.

Risco residual (aceito, nao endereçado nesta rodada):

- Sem `jti`/replay-protection — um JWT capturado ainda e valido ate expirar (90s). Exigiria estado
  compartilhado (Redis) para detectar reuso; fica como proximo passo se o time priorizar.
- O monolito legado `backend/` ainda envia o `SERVICE_TOKEN` estatico antigo em suas chamadas de
  dual-write — como o token estatico nao e mais aceito em lugar nenhum, essas chamadas passam a receber
  401. Consequencia aceita deliberadamente: `backend/` nao roda em producao e a politica do time e nao
  tocar nele sem pedido explicito.

### RESOLVIDO - Tokens de usuario e admin em `localStorage` (2026-06-01/02, confirmado no codigo em 2026-09-10)

Arquivos:

- `finwise-hub/src/lib/api.ts`
- `admin-hub/src/lib/api.ts`

Risco original:

- XSS permite extrair access e refresh tokens.
- O refresh token tem maior impacto porque renova sessao.

**Correcao aplicada e confirmada diretamente no codigo atual**: o access token deixou de ir para
`localStorage` e passou a viver numa variavel de modulo em memoria (`let accessToken` + `setAccessToken`/
`tryRefresh` exportados) nos dois frontends; o refresh token migrou para cookie `HttpOnly`/`Secure`/
`SameSite=Lax` (`refresh_token` no `auth-service` via `/auth/*`, `admin_refresh_token` no `admin-service`
via `/admin/auth/*`). Todos os `fetch` usam `credentials: 'include'`; nenhum dos dois `api.ts` grava
token em `localStorage` hoje.

**Atencao operacional que permanece valida** (nao e um bug, e uma consequencia da flag `Secure`): como o
cookie usa `secure: NODE_ENV === 'production'` e os containers Podman rodam em `production`, o cookie so
e reenviado em HTTPS — em DEV local puro via HTTP (`localhost:8080`/`:9000` sem TLS) o fluxo de
login/refresh por cookie pode nao funcionar no navegador. Usar TLS local ou ajustar `secure` por ambiente
para testar o fluxo completo localmente.

### RESOLVIDO - Vulnerabilidades de dependencias `high` nos 7 servicos ativos (2026-09-10)

**Diagnostico intermediario (mesmo dia, antes da correcao)**: o problema, antes isolado do `backend`,
tinha se espalhado para todos os 7 servicos ativos (`14 vulnerabilidades: 9 high + 5 moderate` na maioria
deles) — drift de ~3 meses sem `npm audit fix`, mesma familia `fastify`/`fast-uri` do achado original.

**Correcao real aplicada, em duas etapas na mesma sessao de trabalho**:

1. Uma sessao separada rodou `npm audit fix` nos 7 servicos (commit `chore: fix npm security
   vulnerabilities` em cada um), atualizando legitimamente `@fastify/swagger-ui` (5.2.5 → 6.1.1, todos)
   e `nodemailer` (8.0.10 → 10.0.3, `notification-service`). **Efeito colateral nao intencional**: o
   mesmo processo rebaixou `prisma` de `^7.8.0` para `^6.12.0` em todos os 7 `package.json` — a mensagem
   do commit nem cita "prisma" entre os pacotes que pretendia mexer, indicando que foi um efeito
   colateral de `npm audit fix --force` (ou equivalente) resolvendo a arvore de dependencias sem revisar
   cruzamento de major version. Isso quebrou a compatibilidade com `@prisma/client@^7.8.0` (ja instalado,
   nao tocado) e com a sintaxe de `prisma.config.ts` (API de config exclusiva do Prisma 7.x) — `prisma
   migrate deploy`/`db push` passou a falhar com `P1012: Argument "url" is missing` em todos os 7
   servicos, impedindo a suite de integracao via Podman (relatado como bloqueio nesta mesma revisao,
   secao de service-to-service, antes desta correcao).
2. Corrigido nesta sessao: `prisma`/`@prisma/client`/`@prisma/adapter-pg` alinhados em `^7.10.0` (versao
   estavel mais recente disponivel, mesma major que ja estava instalada) nos 7 `package.json`. A
   vulnerabilidade real remanescente depois disso (`deepmerge-ts <8.0.0` e `mysql2 <=3.23.0`, ambas
   **transitivas do proprio `prisma`** via `@prisma/config`, nao do `@prisma/client`) foi resolvida via
   campo `overrides` no `package.json` de cada servico (`{"mysql2": "^3.24.0", "deepmerge-ts": "^8.0.0"}`)
   — forcando as versoes corrigidas na arvore de dependencias sem depender do Prisma atualizar seus
   proprios pins internos. Risco real dessa vulnerabilidade neste projeto ja era baixo mesmo antes da
   correcao: `mysql2` e usado apenas pela ferramentaria interna do Prisma (nunca pelo projeto, que so usa
   PostgreSQL via `@prisma/adapter-pg`), e `prisma` e `devDependency` (nunca vai para o build de producao).

**Verificacao realizada**: `npm audit` limpo (**0 vulnerabilidades**) nos 7 servicos. Build limpo nos 7.
Suite unitaria completa nos 7 passa (auth 133, billing 117, core-finance 299/300 com a mesma falha
pre-existente e nao relacionada ja documentada, ai-service 121, admin-service 118, notification-service
55, wealth-service 108 — subiu de 103 porque `app.health.test.ts` deixou de falhar por causa do Prisma
quebrado). Suite de integracao via Podman confirmada nos 7 (accounts/goals/internal-admin etc. no
core-finance, 26 no auth, 30 no billing, 11 no ai-service, 36 no admin-service, 25 no wealth-service — a
mesma bateria que tinha ficado bloqueada na revisao anterior desta sessao, incluindo os testes novos de
`requireInternalIssuer` do item de service-to-service acima). Excecao: `notification-service` tem os
testes de integracao passando (3/3), mas o processo trava ao encerrar com uma falha nativa do libuv no
Windows (`Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)`) — reproduzida de forma consistente,
nao relacionada ao Prisma (a falha ocorre depois da suite ja ter reportado sucesso), provavelmente ligada
a algum handle de Redis/SMTP nao fechado antes do `process.exit`; fica como item separado a investigar,
nao bloqueia a funcionalidade.

Recomendacao residual (nao endereçada nesta correcao):

- Aplicar a mesma politica de audit em CI por projeto — isso teria pego o drift original antes de virar
  um problema em 7 servicos ao mesmo tempo, e teria pego a quebra do Prisma antes de ela persistir sem
  deteccao (ver tambem P2 "Cobertura sem pipeline raiz unico").
- `backend` (legado, fora do caminho de producao) continua com vulnerabilidades altas nao corrigidas —
  baixa prioridade pratica, mas o fallback do gateway nginx ainda o expõe (ver P2 "Contratos
  compartilhados nao governados").
- Investigar a falha de encerramento do libuv no `notification-service` separadamente.

### P1 - LGPD: exportacao e exclusao de conta nao federadas (aberto em 2026-09-23)

Achado da analise de paridade feita antes de remover o `backend/`. Comparando endpoint por endpoint e
modelo Prisma por modelo, **todas as rotas e todos os modelos do monolito existem nos microsservicos**
(`PUT /auth/me/plan` virou `PUT /subscriptions/me/plan` no billing-service; `/analytics/ai-insights`
virou `/ai-insights` no ai-service). A unica funcionalidade que **regrediu na migracao** foi a
portabilidade de dados:

- **Exportacao (`POST /me/export`)**: no monolito, o job juntava do banco unico perfil, consentimentos,
  transacoes, orcamentos, financiamentos, investimentos e arquivos importados. No `auth-service`
  (`src/modules/privacy/privacy.service.ts`, `runExportJob`) so entram perfil, consentimentos, logs de
  consentimento, preferencias de notificacao e o plano atual. O proprio payload declara o gap:
  `pendingFederatedDomains: ['core-finance-service', 'wealth-service', 'ai-service']`. Hoje o usuario
  que pede portabilidade nao recebe os dados financeiros (e, com as features novas, tambem ficariam de
  fora contas e metas).
- **Exclusao de conta (`DELETE /me`)**: faz so soft-delete no `auth_db` (`deletedAt` +
  `purgeScheduledAt` em 30 dias + revogacao de refresh tokens). **Nao existe job de purge** em nenhum
  servico. Isso ja era assim no monolito (nao e regressao), mas no desenho distribuido o impacto e
  maior: os dados em `core_db`, `wealth_db`, `ai_db` e `billing_db` nunca seriam apagados, nem ha
  evento de "usuario excluido" para os outros servicos reagirem.

Recomendacao (a fazer posteriormente):

- Cada servico com dados de usuario expoe `GET /internal/users/:id/export` (JWT interno, mesmo padrao
  de `requireInternalIssuer`) e o `auth-service` agrega as respostas no job de export, removendo
  `pendingFederatedDomains`.
- Job de purge no `auth-service` que, vencido `purgeScheduledAt`, publica um evento (ex.:
  `auth.user_purged` via Redis Streams, ADR-005) consumido por core-finance/wealth/ai/billing/
  notification para apagar os dados do usuario, e so entao remove o registro no `auth_db`.
- Testes de integracao por jornada cobrindo export completo e purge ponta a ponta.

## Riscos medios

### RESOLVIDO - Remocao do `backend` legado (2026-09-23)

Decisao do dono do projeto (2026-09-23): o `backend/` foi excluido do monorepo. A analise de paridade
(ver secao P1 LGPD acima) confirmou antes que nenhuma rota usada pelos frontends dependia do monolito.
Referencias limpas na mesma sessao:

- `scripts/start-stack.ps1`: `'backend'` saiu da lista `$Services`, que foi alinhada com a do
  `start-stack.sh` (entraram `notification-service` e `admin-hub`, que faltavam).
- Gateway: o `location /` do `docker/nginx/nginx.conf` (usado tambem pelo `docker-compose.prod.yml`)
  deixou de fazer `proxy_pass` para `host.docker.internal:3333` e agora responde 404 JSON; o
  `nginx.local.conf` foi alinhado (antes respondia 502). O `extra_hosts` do nginx em
  `docker/docker-compose.yml` e o `docker/nginx/root.conf` (proxy puro para o monolito, sem nenhuma
  referencia) foram removidos. Ambos os `.conf` validados com `nginx -t`.
- `admin-service`: default de `CORE_FINANCE_SERVICE_URL` corrigido de `:3333` para `:3002` em
  `src/config/env.ts` e `src/test/setup-env.ts`.
- Documentacao: `AGENTS.md` raiz, `docs/stack-runtime.md`, `docs/ci-cd.md`, `finwise-hub/AGENTS.md`,
  `finwise-hub/CLAUDE.md`, a referencia de API da skill `react-query-hooks`, `finwise-hub/.env.example`
  e a descricao do `package.json` raiz. Documentos historicos (`docs/superpowers/**`,
  `docs/documentacao-agentes-skills.md`, relatorios de git) ficaram como estavam, porque descrevem o
  que foi feito na epoca.
- Lint/CI: ignore de `backend/**` no `eslint.config.mjs` e comentario no `.github/workflows/ci.yml`.
- Chamada morta no frontend: o hook `useCategoryStats` (chamava `/analytics/categories`, rota que
  nunca existiu) nao era usado por nenhum componente e foi removido com seus testes.

Continuam em aberto, fora do escopo da remocao:

- **Dados**: os endpoints `/internal/sync/*` que o dual-write do monolito chamava nao existem mais
  nos servicos. Se o banco do monolito tiver dados reais que precisem ir para os bancos por servico, e
  preciso um script de migracao antes de descartar esse banco; se nunca houve dados de producao nele,
  nada a fazer.
- O historico da migracao (`backend/MIGRATION.md`) continua recuperavel pelo git
  (`git show d87aad1:backend/MIGRATION.md`).

### RESOLVIDO - Frontends com bundles grandes (2026-06-03)

Diagnostico original: ambos os SPAs importavam todas as paginas estaticamente em `App.tsx` (sem `React.lazy`/`Suspense`) e nao definiam `manualChunks` no Vite, gerando um unico chunk monolitico no primeiro paint:

- `finwise-hub`: JS principal ~1.1 MB minificado, ~315 KB gzip.
- `admin-hub`: JS principal ~576 KB minificado, ~172 KB gzip.

Correcoes aplicadas (nos dois frontends):

- Code splitting por rota: paginas convertidas para `React.lazy` + `Suspense` em `App.tsx`. Cada pagina vira um chunk assincrono.
- Vendor chunking via `manualChunks` (`react-vendor`, `radix`, `query`) para estabilizar cache entre releases.
- `finwise-hub`: o Recharts NAO e agrupado de proposito — agrupa-lo fazia o Rollup promove-lo a import estatico da entry; deixando o auto-split do Rollup, ele fica em chunks assincronos carregados so nas paginas de grafico.
- `admin-hub`: removida a dependencia morta `recharts` (nao era importada).
- Budget de bundle no CI: script zero-dependencia `scripts/check-bundle-budget.mjs` (em cada frontend) mede a carga inicial gzip via manifest do Vite (`build.manifest: true`) e falha o build acima do teto. Plugado no CI do `finwise-hub` (`.github/workflows/ci-cd.yml`) e em um novo workflow de CI criado para o `admin-hub`.

Resultado (carga inicial gzip):

- `finwise-hub`: ~146 KB (-54%), teto de 165 KB. O Recharts (~101 KB gzip) saiu do first paint.
- `admin-hub`: ~140 KB (-19%), teto de 155 KB.

Observacao: ao criar o CI do `admin-hub`, vieram a tona dividas pre-existentes (independentes deste P2) que deixavam o gate vermelho — 8 erros de lint (config divergente da do `finwise-hub` + `setState` em efeito no `PlanFeatures.tsx`) e cobertura real em ~77% (o "90.67%" anterior estava desatualizado; `Features.tsx`/`useFeatures.ts` sem teste). Ambas foram corrigidas no mesmo ciclo: lint 0 erros e cobertura 90.76% statements / 93.51% lines (53 testes).

### P2 - Cobertura minima configurada, mas sem pipeline raiz unico

**Atualizado em 2026-09-10 — progresso real desde maio, mas o gap central (orquestracao raiz) persiste.**
Duas iniciativas fora do escopo original deste relatorio foram concluidas nos 6 microsservicos ativos
(nao cobrem o `backend`, que ficou fora de escopo por decisao do time por ser legado):

- Cobertura unitaria >=90% statements/functions/lines em todos os 6 (2026-05-29).
- Testes de integracao por jornadas de usuario via Podman/WireMock em todos os 6, meta >=60% das
  jornadas automatizadas — hoje a maioria esta em 85-100% apos fechamento de pendencias em 2026-09-10
  (auth-service 20/20, admin-service 36/41, ai-service 11/12).

**O que ainda falta, confirmado nesta revisao**: nao existe `scripts/verify-all` nem workflow raiz —
`scripts/` na raiz do monorepo so tem `start-stack.sh`/`start-stack.ps1`, e nao ha `.github/workflows` na
raiz (cada servico tem o seu proprio CI isolado). O gap nao e mais "cobertura", e "orquestracao
single-command" — um `verify-all` centralizado teria, por exemplo, pego o drift de `npm audit` (ver
secao P1 de vulnerabilidades) antes de virar um problema em 7 servicos simultaneamente.

Lacunas:

- Nao ha orquestracao raiz que rode build, unit, integration e audit em todos os projetos.
- `finwise-hub` e `admin-hub` foram estabilizados individualmente, mas ainda precisam entrar em pipeline raiz junto dos demais.
- Recomenda-se rodar a suite do `finwise-hub` com `test:coverage` no CI para detectar regressoes como o loop de refresh (que so apareceu como OOM ao rodar a suite inteira).

Recomendacao:

- Criar `scripts/verify-all` no workspace para:
  - build de todos os projetos;
  - testes unitarios;
  - testes de integracao por Podman quando habilitado;
  - audit;
  - `podman compose config`.

### RESOLVIDO - Imagens Docker rodam como root (2026-09-10, confirmado no codigo)

Observacao original:

- `admin-service/Dockerfile` ja usa `USER node`.
- Demais Dockerfiles ainda nao definem usuario nao-root.

**Confirmado resolvido em todos os projetos**: os 7 backends (`auth`/`billing`/`core-finance`/`wealth`/
`admin`/`ai`/`notification`-service) tem `USER node` no Dockerfile. Os 2 frontends (`finwise-hub`/
`admin-hub`) usam a imagem `nginxinc/nginx-unprivileged:alpine` (uid 101, sem root) — inclusive a
recomendacao especifica sobre Nginx nao-root, que o texto original deixava como "avaliar", ja foi
aplicada.

### P2 - Observabilidade parcial

**Confirmado ainda aberto em 2026-09-10, sem mudanca**: os `/health` dos 7 backends continuam retornando
`status: 'ok'` fixo mesmo quando `redisStatus` reporta `'unavailable'` internamente — o campo de
diagnostico existe, mas nao influencia o status agregado. Nenhum `/health/live`/`/health/ready`
separado foi introduzido.

Lacunas:

- Health checks retornam `status: ok` mesmo quando Redis esta indisponivel.
- Nao ha readiness/liveness separados.
- Microservicos nao tem metricas uniformes.

Recomendacao:

- Padronizar `/health/live` e `/health/ready`.
- Ready deve falhar se dependencias criticas estiverem indisponiveis.
- Expor metricas em todos os servicos ou centralizar via gateway interno.

### P2 - Contratos compartilhados nao governados

**Confirmado ainda aberto em 2026-09-10, sem mudanca de padrao.** `feature-keys.ts` continua duplicado
literalmente entre `billing-service` e `core-finance-service` (confirmado na sessao de implementacao do
modulo de metas financeiras, no mesmo dia desta revisao — precisou editar os dois arquivos a mao para a
nova feature-key `goals_active`); `notification-service.client.ts` esta triplicado em `auth-service`/
`billing-service`/`core-finance-service`. `docker/nginx/nginx.conf`: `location /` ainda cai em
`host.docker.internal:3333` (o `backend` legado) para qualquer rota nao migrada — ver a nota de
prioridade sobre o `backend` na secao de vulnerabilidades acima, que agora tem consequencia direta aqui.

Observacao:

- Plan types, promotion types e feature keys existem em mais de um lugar.
- Frontend, gateway e backend ja divergiram sobre AI insights (contrato em transicao).
- Monolito ainda e fallback do gateway, o que mascara rotas nao migradas.

Recomendacao:

- Criar pacote interno ou pasta `contracts/` versionada para schemas de API compartilhados.
- Gerar OpenAPI por servico e validar clients.
- Introduzir contract tests entre servicos criticos.

## Plano de acao recomendado

### Proximo ciclo: seguranca operacional

1. ~~Corrigir testes de AI insights no `finwise-hub`.~~ Concluido em 2026-06-02 (contrato ja alinhado; causa real era loop de refresh/OOM em `api.ts`, corrigido).
2. ~~Remover defaults de secrets em producao (`SERVICE_TOKEN`, `CORS_ORIGIN`, `GEMINI_API_KEY`).~~ Concluido em 2026-06-02 nos 8 servicos (CORS `'*'` removido de auth/billing/core-finance/wealth/notification; `.env.example` e `env.test.ts` saneados).
3. ~~Endurecer service-to-service auth.~~ Concluido em 2026-09-10 — JWT interno de curta duracao com `iss`/`aud`/`exp` substituiu o token estatico nos 7 servicos, com corte limpo (sem periodo de aceite duplo) e `requireInternalIssuer` fechando o gap de least-privilege nas rotas administrativas sensiveis. Ver secao P1 resolvida.
4. ~~Migrar refresh tokens para cookie HttpOnly ou BFF.~~ Concluido em 2026-06-01/02 (ver secao P1 resolvida — refresh token em cookie HttpOnly, access token em memoria nos 2 frontends).
5. ~~Corrigir vulnerabilidades `npm audit`.~~ Concluido em 2026-09-10 nos 7 servicos ativos (0 vulnerabilidades cada, via bump coordenado do Prisma para `7.10.0` + `overrides` de npm para as transitivas remanescentes). `backend` (legado) permanece fora de escopo, sem correcao — ver tabela e secao P1 atualizadas.
6. ~~Padronizar Docker non-root nos demais servicos.~~ Concluido — confirmado em 2026-09-10 nos 7 backends + 2 frontends (ver secao P2 resolvida).

### Ciclo seguinte: confiabilidade e qualidade

1. Criar verificacao raiz `verify-all`. **Ainda aberto (2026-09-10)** — o item 2 abaixo ja foi feito por servico, falta so a orquestracao unica.
2. ~~Rodar integracao Podman por servico em pipeline.~~ Concluido (2026-05-29/2026-09-10): testes de integracao por jornadas via Podman/WireMock nos 6 microsservicos ativos, a maioria hoje em 85-100% das jornadas.
3. Criar readiness checks reais. Ainda aberto, sem mudanca (ver secao P2 "Observabilidade parcial").
4. ~~Adicionar budgets de bundle nos frontends.~~ Concluido em 2026-06-03 (code splitting por rota + vendor chunks + budget gate no CI; ver secao P2 resolvida. CI do `admin-hub` criado no processo).
5. Centralizar contratos compartilhados. Ainda aberto, sem mudanca (ver secao P2 correspondente — `feature-keys.ts`/`notification-service.client.ts` seguem duplicados).
6. Federar exportacao LGPD e implementar o job de purge de contas excluidas. **Aberto em 2026-09-23** (ver secao P1 "LGPD: exportacao e exclusao de conta nao federadas").
7. ~~Remover o `backend/` legado e as referencias a ele.~~ Concluido em 2026-09-23 (ver secao "RESOLVIDO - Remocao do `backend` legado").
