# Revisão final da branch — fix-pentest-2026-09-26

Range: `5ef3b6d..a915910` (48 commits, 202 arquivos). Revisão somente leitura; nenhuma suíte executada.

## Passadas realizadas (`git diff 5ef3b6d..a915910 -- <área>`)

1. `docker/`, `scripts/`, `docs/ci-cd.md`, `.github/`, `AGENTS.md`: boot do prod, deploy, rollback e CI. Também foram lidos o `ci.yml` e o `cd.yml`, que não mudaram.
2. `*/src/config/env.ts` e `*/src/app.ts` dos 7 backends: flags novas, recusas de boot, CORS e rate limit.
3. Rotas internas mais **todos** os clientes `signInternalToken(...)` do monorepo: allowlists de `iss` comparadas com os chamadores reais.
4. `token-revocation` e `verify-jwt`/`authenticate` em auth, billing, core, ai e wealth: chave, TTL e instância do Redis.
5. auth-service: política de senha, trava de login, avatar e privacy (`revokeUser`).
6. admin-service: auth controller/service, trava, cookie, seed guard e env.
7. ai-service: migration `20260926190000`, `schema.prisma`, cache, `categorization.*` e contrato de `/internal/categorize` com `core-finance-service` (`ai-service.client.ts`, `transaction.service.ts`, `invoice.service.ts`).
8. core-finance: `category-ownership`, paginação e `internal-sync`.
9. wealth: Redis, rate limit, harness de integração (`.cmd`/`.sh`, `podman-compose.integration.yml`, `helpers/runtime.ts`) e `jest.setup`.
10. Frontends: `nginx.conf`, `security-headers.conf`, Dockerfiles, `docker-compose.yml` de dev, `api.ts` e `Auth.tsx`.
11. `e2e/README.md`, `e2e/src/global-setup.ts`, `e2e/src/config.ts` e `.env.example`, comparados com os composes de dev por serviço e os `.env` locais (só as chaves `CORS_ORIGIN`/`NODE_ENV`/`REDIS_URL`, sem imprimir segredos).

---

### Strengths

- **Recusa de boot no lugar de falha silenciosa.** A recusa acontece no `env.ts` (`RATE_LIMIT_DISABLED`+production, `CORS_ORIGIN=*`+production), e o bypass de rate limit deixou de depender de `NODE_ENV`, o que fecha o vetor exato do achado 13. O prod compose fixa `NODE_ENV: production` e não define o flag, então o default é seguro.
- **Revogação consistente.** `revoked_user:{userId}` tem o mesmo formato nos 5 consumidores e usa a mesma instância/db do Redis, porque todos herdam `REDIS_URL: redis://redis:6379` do `x-backend-env`. O TTL é derivado da mesma constante que alimenta o `expiresIn` do JWT, com teste `exp - iat = 900`. O fail-open está documentado.
- **Migration do ai-service aditiva e bem documentada.** O modo degradado de rollback está explícito no SQL (Ruling P6). O índice único composto com `user_id NULL` não conflita com as linhas legadas, porque NULLs são distintos no Postgres. Todas as leituras e escritas de `TransactionCache`/`CompanyIntelligence` agora são escopadas por usuário, e as estatísticas são só agregadas.
- **IDOR de categoria tratado por helper único.** `assertCategoryOwnedBy` cobre budget, goal create/update e category create/update. As transações já resolvem contra `findAll(userId)`, então a classe inteira está coberta.
- **Trava de login por conta com escopo correto.** No admin, só credencial inválida conta para a trava (`InvalidAdminCredentialsError`). O auth não revela se a conta existe. O preflight do E2E continua funcionando, porque o 429 da trava não traz `x-ratelimit-limit`.
- **Correções de infra sólidas.** O `add_header` foi reincluído em cada location dos SPAs. O formato `tag@digest` é compatível com o Dependabot. O actionlint está pinado por release e checksum. `SERVICE_TOKEN` morto foi removido.
- **`finwise-hub` com melhor UX de erro.** O `api.ts` agora mostra o `errors[0].message` da política de senha.

---

### Issues

#### Critical (Must Fix)

**C1 — O primeiro deploy com a configuração padrão derruba o gateway, e o rollback automático não o recupera.**
`docker/docker-compose.prod.yml:106-113`, `scripts/deploy-remote.sh` (sem preflight) e `docs/ci-cd.md:86-106`.
- **O que está errado.** O nginx de prod agora faz `exit 1` quando `GATEWAY_TRUSTED_PROXIES` e `GATEWAY_NO_TRUSTED_PROXIES` estão ambos vazios, e esse é exatamente o estado de qualquer host existente. O pentest registrou o default vazio, e o template de `.env` em `docs/ci-cd.md` §3 não traz nenhuma das duas variáveis. Esse template é o bloco que o operador copia; a instrução nova ficou só em §3.1.
- **Por que importa.** O CD envia o compose novo por `scp` **antes** de rodar o `deploy-remote.sh`. O `compose up -d --wait` recria o nginx, porque o `command` mudou, e o nginx entra em crash-loop. O trap `rollback` restaura só o `.env` (a `IMAGE_TAG`) e roda `compose up` com o **mesmo compose novo**. A imagem do nginx não é versionada pela `IMAGE_TAG`, então o guard continua lá e o rollback também falha ("Intervenção manual necessária"). Resultado: indisponibilidade total, já que o gateway é a única porta exposta, primeiro em staging e depois em produção.
- **Como corrigir (qualquer uma das opções):**
  - (a) Adicionar um preflight em `deploy-remote.sh`, na seção "Pré-condições" e **antes** de `trap rollback EXIT`, que lê o `$ENV_FILE` e aborta com mensagem clara se as duas variáveis estiverem vazias. Assim nenhum container é tocado.
  - (b) Colocar `GATEWAY_TRUSTED_PROXIES`/`GATEWAY_NO_TRUSTED_PROXIES` no template de `.env` do `docs/ci-cd.md`, com uma nota de upgrade ("hosts existentes: adicione antes do próximo deploy").
  - (c) Registrar o item no checklist do plano. O item atual só cobre o caso com LB.

  O ideal é (a) + (b).

**C2 — A allowlist de `/internal/subscriptions/:userId/features` exclui o auth-service, um chamador real.**
`billing-service/src/modules/internal/internal-subscriptions.routes.ts:12`. O chamador é `auth-service/src/lib/billing-service.client.ts:30` (`getBillingSnapshot`, que assina com `iss: 'auth-service'`).
- **O que está errado.** `SUBSCRIPTION_READERS = ['ai-service', 'core-finance-service', 'wealth-service']`. A tabela da Fase 2 (fase-2-report.md:29) omitiu esse chamador, e o review da Fase 2 não percebeu.
- **Por que importa.** O billing responde 403, e `current-plan.ts:fetchCurrentPlanFromDb` engole o erro e cai no **fallback FREE**, que é gravado no plan-cache. Com isso, `GET /auth/me` (`currentPlan`) e o claim `planType` do access token (`buildAccessTokenClaims`) passam a dizer FREE para **todos** os usuários PRO/FAMILY. No SPA, `PlanTab`, `FamilyTab`, `useDataScope`, `useFamily` e `lib/plans.ts` escondem recursos pagos e a visão familiar. A regressão é silenciosa (só um `console.warn`). A integração do auth não pega o problema porque stuba o billing no WireMock; o E2E pegaria.
- **Como corrigir:**
  1. Adicionar `'auth-service'` a `SUBSCRIPTION_READERS`, sem incluí-lo em `FAMILY_READERS`.
  2. Adicionar um teste positivo 200 com `iss: 'auth-service'` no `internal-subscriptions.routes.test.ts`.
  3. Refazer o grep de `signInternalToken('<aud>')` para **todos** os audiences, conferindo cada chamada com as allowlists.
  4. Se alguma imagem com esse bug chegou a rodar, invalidar o plan-cache do auth depois do deploy da correção.

**C3 — O job de integração do CI não sobe Redis para o wealth-service, e o CI fica vermelho.**
`.github/workflows/ci.yml:248-251` (`redis_port: ''  # wealth-service não usa Redis`) e `:286-288`.
- **O que está errado.** O wealth agora exige `REDIS_URL` (o `.env.integration` aponta para `localhost:6380`), e `src/test/integration/token-revocation.test.ts` grava a marca com `redis.set(...)`. Sem Redis, o `set` falha depois de `maxRetriesPerRequest: 3` e o teste de 401 quebra. `ci.yml` não foi alterado na branch, e nenhum report o menciona.
- **Por que importa.** O PR toca o wealth-service, então o job `Integração wealth-service` roda e reprova, e o gate final (`needs: [..., integration, ...]`) bloqueia o merge.
- **Como corrigir.** No `include` do wealth, trocar para `redis_port: '6380'` e remover o comentário. Isso não mexe em `uses:`, então o gate de SHA-pin não é afetado.

#### Important (Should Fix)

**I1 — O stack de dev padrão não sobe mais o billing-service nem o wealth-service.**
`billing-service/docker-compose.yml:10,20` e `wealth-service/docker-compose.yml:10,21`.
- **O que está errado.** Os dois composes têm `NODE_ENV: ${E2E_NODE_ENV:-production}` e `CORS_ORIGIN: ${CORS_ORIGIN:-*}`. Os `.env` locais reais (checkout principal) também têm `CORS_ORIGIN=*`. Com a nova recusa de `*` em production, os dois containers entram em crash-loop no `scripts/start-stack.sh` e em qualquer `podman compose up` sem opt-in de E2E. O E2E escapa porque usa `E2E_NODE_ENV=integration-test`.
- **Como corrigir.** Mudar o default do compose para `${CORS_ORIGIN:-http://localhost:8080}`, como os outros serviços, e avisar para trocar `CORS_ORIGIN=*` nos `.env` locais. Outra opção é fazer o compose de dev não depender do `CORS_ORIGIN` do `.env` de `npm run dev`.

**I2 — A CSP `connect-src 'self'` quebra os SPAs containerizados de dev.**
`finwise-hub/security-headers.conf:19` e `admin-hub/security-headers.conf:19`.
- **O que está errado.** `finwise-hub/docker-compose.yml:7` compila com `VITE_API_URL=http://localhost:9000`, e `admin-hub/docker-compose.yml:7` com `VITE_ADMIN_API_URL=http://localhost:4001`. Ambos são cross-origin em relação a `:8080`/`:8081`, então o navegador bloqueia **toda** chamada de API, incluindo o login. O `start-stack.sh` sobe esses dois containers. Em prod (`/api` e `/` na mesma origem) está correto. A verificação da Fase 6 só testou o build same-origin.
- **Como corrigir.** Gerar o `connect-src` por `envsubst` no start do container, a partir de uma variável com default `'self'` (o compose de dev passa a origem da API). Outra opção é um build-arg que acrescenta a origem da API na CSP. No mínimo, documentar que o SPA de dev precisa de `npm run dev`.

**I3 — A validação nova de `/internal/categorize` rejeita lotes que o core-finance envia legitimamente, e a categorização inteira vira "Outros" sem aviso.**
`ai-service/src/modules/categorization/categorization.schema.ts:17-21`, ligado agora em `categorization.controller.ts:27`. Os chamadores são `core-finance-service/src/modules/transactions/transaction.service.ts:540` e `invoices/invoice.service.ts:65`.
- **O que está errado.** O schema, que já existia mas estava desligado, exige `transactions.max(200)`, `description.min(1)` e `categories.min(1)`. O core-finance não fatia o lote: um extrato ou fatura com mais de 200 linhas, ou com **uma única** linha de descrição vazia (memo OFX vazio, por exemplo), recebe 400. O `AiServiceClient.categorize` engole o erro e devolve `categoryName: 'Outros', confidence: 0` para **todas** as transações. Antes, essas importações eram categorizadas.
- **Como corrigir.** No `AiServiceClient.categorize`, fatiar em blocos de até 200 e filtrar ou substituir descrições vazias antes do envio, ou relaxar esses limites no schema e manter só `userId` UUID, que é a parte de segurança. Adicionar um teste de contrato no core-finance com mais de 200 itens.

**I4 — O passo 6 do E2E (seed do admin) falha num banco novo.**
`e2e/README.md:86` e `admin-service/src/lib/admin-seed-guard.ts:28`.
- **O que está errado.** O README manda rodar `podman exec admin-service npm run seed`. O container do admin tem `NODE_ENV: production` fixo, e o `e2e/.env.example`/`config.ts` usam `Admin@123456`. O guard novo recusa a senha padrão em production, e roda **antes** da checagem de "já existe". Em banco novo o admin não é criado, e as jornadas com admin quebram. Num banco já semeado, o comando só termina com código ≠ 0.
- **Como corrigir.** Atualizar o README para `podman exec -e ADMIN_SEED_PASSWORD=<forte> admin-service npm run seed`, com `ADMIN_PASSWORD` igual no `e2e/.env`, e trocar o default do `e2e/.env.example`. Opcionalmente, mover o guard para depois do `findUnique`, para que reexecutar o seed seja idempotente.

**I5 — O relatório não pode marcar os achados 2/3 como "fechados": com um segredo compartilhado, a allowlist não barra a PoC do pentest.**
`*/src/lib/internal-jwt.ts` (`verifyInternalToken`) e `*/middlewares/require-internal-issuer.ts`.
- **O que está errado.** O `iss` é um campo do payload assinado com o **mesmo** `INTERNAL_JWT_SECRET` nos 7 serviços. Quem tem o segredo, que é o pré-requisito da PoC do achado 2/3, forja `iss: "core-finance-service"` e passa por `USER_CONSENT_READERS`, ou `iss: "auth-service"` e passa por `NOTIFICATION_SENDERS`. A allowlist barra erro honesto ou SSRF num serviço que usa o próprio signer, mas não barra o forjamento com o segredo.
- **Como corrigir.** No `RELATORIO.md` e na memória, marcar 2/3 como **parcial**. Registrar no backlog chaves por serviço, de preferência assimétricas: cada serviço assina com a própria chave privada e os verificadores guardam só as chaves públicas dos emissores permitidos. A recomendação original do pentest ("segredo por par") não foi feita e não aparece como decisão em nenhuma ruling.

#### Minor (Nice to Have)

- **M1 — Script `.cmd` do wealth sem `REDIS_URL`.** Em `wealth-service/scripts/test-integration-podman.cmd:8-14`, sem `set REDIS_URL=redis://localhost:6380` o `dotenv` preenche a partir de `wealth-service/.env`. Seguindo o `.env.example` novo, isso aponta para `localhost:6379`, o Redis **compartilhado de dev**, e `resetIntegrationDatabase` faz `flushdb()` nele. Se a variável estiver ausente, o boot falha. Corrigir adicionando a linha. Relacionado: o `wealth-service/.env` local não tem `REDIS_URL`, então `npm run dev` do wealth não sobe até alguém adicioná-la. O `.env.example` já documenta.
- **M2 — O guard aceita "false".** Em `docker/docker-compose.prod.yml:109`, `GATEWAY_NO_TRUSTED_PROXIES=false` conta como confirmação, porque o teste é só `-z`. Comparar com `= "true"`.
- **M3 — Cookie do admin alinhado para cima.** O achado 14a foi resolvido estendendo o cookie para 30 dias (`admin-service/src/config/env.ts:22`, default `ADMIN_REFRESH_TOKEN_TTL_DAYS=30`), e não encurtando o TTL do Redis. A sessão admin agora persiste 30 dias no navegador. Considerar default 7.
- **M4 — Linhas legadas com categoria alheia.** Budgets, goals e categorias criados antes da correção com `categoryId`/`parentId` de outro usuário continuam no banco, e o budget continua devolvendo nome e `userId` alheios. O plano §1.1 pedia "revisar a resposta do budget". Rodar uma query de auditoria única e limpar.
- **M5 — `INCR` e `EXPIRE` não atômicos.** Em `auth-service/src/lib/login-lockout.ts:74-77` e `admin-service/src/lib/login-lockout.ts:64-67`, se o `EXPIRE` falhar depois do `INCR`, o contador fica sem TTL e acumula para sempre, e a trava volta a cada 5 falhas. Usar `MULTI` ou `SET key 0 EX NX` antes do `INCR`.
- **M6 — Placeholder de `DATABASE_URL` na imagem final.** `ENV DATABASE_URL=postgresql://postgres:postgres@...` continua no estágio `release` de todos os Dockerfiles de backend (item Baixo do RELATORIO), fora do plano. Registrar como aberto.
- **M7 — Imagens do CI por tag.** O job de integração (`ci.yml:281-297`: `postgres:16-alpine`, `redis:7-alpine`, `wiremock`, `mailpit`) e os `podman-compose.integration.yml` continuam pinados por tag. Está reconhecido como backlog.

---

### Achados do pentest: status

| # | Achado | Status | Observação |
|---|---|---|---|
| 1 | Credenciais padrão do admin | **parcial** | Trava no seed em production (código). A verificação de staging/prod é operacional, e a troca forçada no 1º login não foi implementada. Ver I4 (E2E). |
| 2 | JWT interno sem allowlist de `iss` (PII/LGPD) | **parcial** | Allowlists por rota em todas as rotas internas, mas o segredo compartilhado permite forjar um `iss` permitido (I5). Ver também a regressão C2. |
| 3 | Notificação arbitrária | **parcial** | Mesmo motivo do achado 2 (I5). |
| 4 | Bloqueio de `/internal` só no roteamento | **parcial** | Barreira na aplicação adicionada. A topologia de rede não mudou: serviços e SPAs na `edge` ainda alcançam `/internal` dos serviços na `edge`. |
| 5 | IDOR `categoryId` (budget/goal) | **fechado** | Linhas legadas não saneadas (M4). |
| 6 | Cache de IA sem tenant | **fechado** | Modo degradado no rollback aceito (P6). Migration de contract pendente. |
| 7 | Token válido após soft-delete | **fechado** | core, wealth, ai e billing. Fail-open se o Redis cair (aceito). |
| 8 | SPA sem cabeçalhos | **fechado** (prod) | Regressão em dev (I2). |
| 9 | IDOR `parentId` | **fechado** | |
| 10 | Paginação | **fechado** | |
| 11 | Avatar sem magic bytes | **fechado** | |
| 12 | Política de senha | **fechado** | |
| 13 | Trava por conta e NODE_ENV/rate limit | **fechado** | DoS da trava aceito (P11). |
| 14 | Cookie admin × Redis; wealth sem rate limit | **fechado** | Alinhado para 30 dias (M3). |
| 15 | Supabase no histórico; `GATEWAY_TRUSTED_PROXIES` | **parcial** | Rotação do Supabase é operacional (aberto). O guard do gateway foi implementado, mas quebra o deploy padrão (C1). |
| B | Digests | **fechado** | Dockerfiles e composes principais. Integração e CI por tag (M7). |
| B | `DATABASE_URL` placeholder na imagem | **aberto** | M6. |
| B | `SERVICE_TOKEN` morto | **fechado** | |
| B | Healthcheck do notification | **fechado** | |
| B | Pin do actionlint | **fechado** | |
| B | CORS `*` em billing/wealth | **fechado** (prod) | Regressão no dev (I1). |

**Regressões ou superfícies novas introduzidas pela branch:**
- C2 (plano rebaixado para FREE).
- I1 e I2 (dev).
- I3 (categorização).
- I4 (E2E).

Nenhum endpoint novo nem bypass de autenticação encontrado. As rotas novas de teste e os helpers não são expostos.

---

### Declined to judge

- **DoS por trava de conta** (auth/admin): aceito explicitamente na Ruling P11, com teto de 30 min, sem enumeração e documentado.
- **Fail-open da revogação quando o Redis cai:** decisão registrada na Fase 4B, e o trade-off é razoável para um controle em profundidade.
- **Degradação da imagem antiga do ai-service no rollback** (escrita no cache falha em silêncio e leitura volta a ser global): Ruling P6.
- **Cache de IA frio depois do deploy** (linhas legadas com `user_id NULL` nunca mais casam, gerando mais chamadas ao Gemini): consequência direta da P6 e da migration aditiva. É custo, não correção.
- **O admin-service de dev sem opt-in de `E2E_NODE_ENV`/rate limit:** registrado como backlog na P11 e contornado pelo cache de token do E2E.
- **Duplicação entre os dois `login-lockout.ts`:** minor parked na P11 (dívida aceita).
- **Graceful shutdown do Redis em wealth, core e auth; `console.warn` × logger estruturado:** parked na Fase 4B e pré-existentes.
- **Fase 5 LGPD (export/purge) e pendências de pagamento:** fora do escopo do plano.
- **Purga do histórico do git e rotação do Supabase e da `GEMINI_API_KEY`:** checklist operacional do usuário, não verificável daqui.
- **Robustez do `pdf-parse` contra arquivo hostil:** listado como fora do escopo no plano.
- **Arquivos poliglotas no avatar** (cabeçalho PNG válido + HTML): o impacto é limitado porque o arquivo é servido como `data:image/*`. A checagem de magic bytes atende o achado.
- **Coberturas reportadas (≥90% etc.) e verdes locais:** não reexecutei as suítes, por regra da tarefa. Confiei nos reports, com exceção do job de CI do wealth (C3), que é um problema de ambiente e não de cobertura.
- **Correção do SHA256 do actionlint 1.7.12:** sem acesso de rede para conferir. O report diz que foi executado de ponta a ponta.

---

### Assessment

**Ready to merge?** With fixes

**Reasoning:** Três problemas bloqueiam o merge e o deploy:
- **C1:** o guard do gateway derruba o primeiro deploy padrão sem rollback possível.
- **C2:** a allowlist de `/features` rebaixa em silêncio todos os assinantes para FREE no `/auth/me` e no JWT.
- **C3:** o CI de integração do wealth reprova por falta de Redis.

As três correções são pequenas e localizadas; o resto da branch fecha os achados de forma sólida.
