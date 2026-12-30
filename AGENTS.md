# AGENTS.md

Orientacoes de nivel raiz para agentes de IA ao trabalhar neste monorepo.

Cada subprojeto possui seu proprio `AGENTS.md`. Agents, skills e hooks sao compartilhados e ficam no `.claude/` desta raiz (ver "Agentes, skills e fluxo de desenvolvimento" no fim). Carregue apenas o relevante para a tarefa em andamento.

## Projetos

### Frontends

- `finwise-hub/` - SPA de financas pessoais. React 18 + Vite + TypeScript + TailwindCSS + shadcn/Radix + TanStack Query.
  Leia `finwise-hub/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `admin-hub/` - SPA de administracao. React 19 + Vite + TypeScript + TailwindCSS + shadcn/Radix + TanStack Query.
  Leia `admin-hub/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

### Backends

- `auth-service/` - Microservico de autenticacao e identidade (PORT 3001). Node.js + TypeScript + Fastify 5 + PostgreSQL + Prisma + Redis + Zod + Jest.
  Leia `auth-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `billing-service/` - Microservico de billing e planos (PORT 3003). Node.js + TypeScript + Fastify 5 + PostgreSQL + Prisma + Redis + Zod + Jest.
  Leia `billing-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `core-finance-service/` - Microservico central de financas (PORT 3002). Node.js + TypeScript + Fastify 5 + PostgreSQL + Prisma + Redis + Zod + Jest + Gemini/LM Studio.
  Leia `core-finance-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `admin-service/` - Microservico administrativo (PORT 4001). Node.js + TypeScript + Fastify 5 + PostgreSQL (admin_db) + Prisma + Redis + Zod + Jest.
  Leia `admin-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `ai-service/` - Microservico de IA: categorizacao e insights (PORT 3004). Node.js + TypeScript + Fastify 5 + PostgreSQL + Prisma + Redis + Zod + Jest + Gemini/LM Studio.
  Leia `ai-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

- `notification-service/` - Microservico interno de notificacoes (PORT 3006). Node.js + TypeScript + Fastify 5 + PostgreSQL + Prisma + Redis + Zod + Jest + SMTP.
  Leia `notification-service/AGENTS.md` para roteamento de skills, regras de arquitetura e perfis de agentes.

## Iniciando o Stack Completo

```bash
# 1. Infraestrutura compartilhada (PostgreSQL + Redis + Nginx gateway)
podman compose -f docker/docker-compose.yml up -d

# 2. Frontend usuario - porta :8080
cd finwise-hub && npm.cmd run dev

# 3. Frontend admin - porta :8081
cd admin-hub && npm.cmd run dev
```

Microservicos (quando em execucao):

```bash
cd auth-service && npm run dev      # :3001
cd billing-service && npm run dev   # :3003
cd core-finance-service && npm run dev  # :3002
cd admin-service && npm run dev     # :4001
cd ai-service && npm run dev        # :3004
cd notification-service && npm run dev  # :3006
```

> **`npm run dev` no host nao passa pelo gateway.** O Nginx (`:9000`) faz proxy para nomes de
> container na rede `finwise_net` (`auth-service:3001`, ...), que nao resolvem para processos do host
> (resultado: 502). O `finwise-hub` (`VITE_API_URL=http://localhost:9000`) so funciona de ponta a ponta
> com os servicos em container: `./scripts/start-stack.sh --build`. Veja `docs/stack-runtime.md`.
> O `admin-hub` fala direto com o `admin-service` (`:4001`) e nao depende do gateway.

### Docker nas sessoes de agente (nuvem)

Nas sessoes de agente na nuvem ha **Docker** (Engine + Compose), nao Podman. Os mesmos arquivos
de compose funcionam com `docker compose -f <arquivo> ...`. Antes de usar:

- O daemon **nao sobe sozinho**: inicie com `nohup dockerd > /tmp/dockerd.log 2>&1 &` e espere
  `docker info` responder.
- O Docker Hub anonimo devolve **429**: configure o mirror `mirror.gcr.io` em
  `/etc/docker/daemon.json` antes de subir o daemon.
- `scripts/start-stack.sh` chama `podman` direto; rode os passos equivalentes com `docker compose`.
  Os testes de integracao usam `INTEGRATION_COMPOSE='docker compose' node scripts/test-integration-all.mjs`.
- **Nao carregue `.env.integration` com `source`**: o bash remove as aspas do JSON das chaves
  Ed25519 e os testes falham em `JSON.parse`. Leia as linhas cruas, como o CI faz (o runner da raiz ja faz).
- **Integracao dos backends**: cada servico tem portas proprias (Postgres 5441-5446, Redis 6441-6446,
  WireMock 8441-8446), entao os 6 rodam juntos com `node scripts/test-integration-all.mjs [--only a,b] [--jobs N]`
  (tabela em `docs/stack-runtime.md`). Nao use porta literal em teste: leia do `.env.integration`.

Passo a passo completo em `docs/stack-runtime.md`, secao "Docker nas sessoes de agente".

Apenas na primeira execucao (por servico):

```bash
npx prisma migrate dev
```

## CI/CD

Pipeline unico para os 9 projetos ativos em `.github/workflows/`. O CI roda
apenas os projetos afetados por cada PR; o CD constroi cada imagem uma vez e
promove a mesma tag por staging e producao.

Leia `docs/ci-cd.md` para configuracao inicial, operacao e diagnostico.

Duas regras que valem para qualquer mudanca:

- **Migrations sao aditivas (expand/contract).** O rollback do CD reverte a
  imagem, nunca o banco. Uma migration destrutiva deixa a versao anterior sem
  conseguir ler o esquema, e ai nao ha rollback possivel.
- **Actions sao pinadas por SHA.** O proprio pipeline recusa merge de workflow
  que referencie action de terceiro por tag ou branch.

## Arquitetura do Sistema

```text
Browser (finwise-hub :8080)
  -> api.ts (fetch wrapper, injecao JWT, fila de refresh 401)
       -> Gateway Nginx (:9000)
            -> Rotas -> microservicos
               -> auth-service (:3001) - autenticacao, JWT, LGPD
               -> billing-service (:3003) - planos, assinaturas, cupons
               -> core-finance-service (:3002) - transacoes, analytics, IA, investimentos, financiamentos
               -> ai-service (:3004) - insights de IA (/ai-insights) e chat com os dados (/ai-chat)
            -> Rota sem dono -> 404 JSON no proprio gateway

Browser (admin-hub :8081)
  -> api.ts (admin token, refresh automatico)
       -> admin-service (:4001) - admins, planos, promocoes, auditoria
            -> billing-service (:3003) - gestao de planos via HTTP interno
            -> auth-service (:3001) - gestao de usuarios via HTTP interno

ai-service (background)
  -> Redis Streams: consome requests de categorizacao e insights
  -> Gemini API (primario) / LM Studio (fallback local, API compativel com OpenAI)
  -> Publica resultados de volta nas streams

notification-service (background)
  -> Redis Streams: consome notifications.requests (pedidos assinados com Ed25519 pelos servicos
     produtores) e notifications.delivery_requests (entrega, com retry)
  -> REST interno: /internal/notifications (JWT interno) segue disponivel para consulta e diagnostico
  -> SMTP generico (v1) / adapters preparados para SMS, WhatsApp e push
```

## Comunicacao Entre Servicos

| Direcao | Mecanismo | Uso |
|---|---|---|
| HTTP sincrono | REST + JWT interno (header `x-service-token`, chave privada Ed25519 por servico) | auth-service <-> billing-service <-> core-finance-service |
| Redis Streams | XADD/XREADGROUP | billing -> cache invalidation (todos); ai-service workers |
| HTTP sincrono | REST + ADMIN_JWT | admin-hub -> admin-service |
| HTTP interno | JWT interno (`x-service-token`, chave privada Ed25519 por servico) | admin-service -> billing-service (planos) |
| Redis Streams | XADD em `notifications.requests`, pedido assinado com a chave Ed25519 do servico emissor; XREADGROUP + XAUTOCLAIM no consumidor | auth/billing/core-finance/admin-service -> notification-service -> providers de notificacao |

## Configuracao de Ambiente

**Variaveis compartilhadas por todos os servicos backend:**

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/<nome_db>
JWT_SECRET=<min 32 chars>
# Achado I5 (pentest 2026-09-26): chave Ed25519 propria por servico (o segredo HMAC
# compartilhado de antes nao existe mais). Gere com scripts/generate-internal-keys.mjs.
INTERNAL_JWT_PRIVATE_KEY=<jwk-privada-ed25519-deste-servico>
INTERNAL_JWT_PUBLIC_KEYS=<json-mapa-servico-para-jwk-publica-dos-emissores-confiados>
REDIS_URL=redis://localhost:6379
```

**admin-service** usa banco e secret separados:

```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/admin_db
ADMIN_JWT_SECRET=<min 32 chars, diferente do JWT_SECRET>
```

**Servicos com IA** (core-finance-service, ai-service):

```env
GEMINI_API_KEY=<key>
# Fallback local: LM Studio (API compativel com OpenAI), so no ai-service
LMSTUDIO_BASE_URL=http://localhost:1234/v1
LMSTUDIO_MODEL=qwen/qwen3.5-9b   # ou o id de um Gemma 4 em `lms ls`
AI_PROVIDERS=gemini,lmstudio
```

**Chat com os dados** (ai-service; todos opcionais, ver `docs/ai-chat.md`):

```env
LMSTUDIO_TOOL_MODE=prompted                # native | prompted | off
AI_CHAT_DAILY_LIMIT=100
AI_CHAT_RETENTION_DAYS=90
```

**notification-service**:

```env
SMTP_HOST=<host>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<user>
SMTP_PASS=<pass>
SMTP_FROM=FinWise <no-reply@finwise.local>
NOTIFICATION_WORKERS_ENABLED=true
NOTIFICATION_MAX_ATTEMPTS=3
```

**Frontends:**

```env
# finwise-hub
VITE_API_URL=http://localhost:9000

# admin-hub
VITE_ADMIN_API_URL=http://localhost:4001
```

## Pontos Chave de Integracao

| Responsabilidade | Localizacao |
|---|---|
| URL base da API (usuario) | `finwise-hub/.env` -> `VITE_API_URL` |
| URL base da API (admin) | `admin-hub/.env` -> `VITE_ADMIN_API_URL` |
| Gateway (rotas da API, dev e prod) | `docker/nginx/api-routes.conf` |
| Gateway dev / prod | `docker/nginx/nginx.conf` / `docker/nginx/nginx.prod.conf` (prod: `app.*` com API em `/api`, `admin.*`) |
| Access token (usuario e admin) | So em memoria, `setAccessToken` em `finwise-hub/src/lib/api.ts` e `admin-hub/src/lib/api.ts` (nunca no localStorage) |
| Refresh token (usuario e admin) | Cookie HttpOnly emitido pelo auth-service / admin-service (`credentials: 'include'`) |
| JWT de usuario (emissao) | `auth-service/src/modules/auth/auth.service.ts` |
| JWT de admin (emissao) | `admin-service/src/modules/admin-auth/admin-auth.service.ts` |
| Feature gates | `billing-service/src/lib/feature-keys.ts` |
| Eventos de plano | Redis Stream `billing.plan_updated` |
| Pedidos de notificacao (produtores) | Redis Stream `notifications.requests`; cliente em `<servico>/src/lib/notification-service.client.ts`; consumo em `notification-service/src/workers/intake.worker.ts` |
| Fila de entrega (interna ao notification-service) | Redis Stream `notifications.delivery_requests` |
| Regras de categorização (aprendizado) | `core-finance-service/src/modules/categorization/` (regras → IA); `merchantKey` espelhado em `ai-service/src/lib/merchant-key.ts` e `core-finance-service/src/lib/merchant-key.ts` (mantenha iguais) |
| Insights da IA (card do Dashboard) | Sinais determinísticos em `core-finance-service/src/modules/analytics/insights/` (`insight-signals.ts` calcula todo número e achado; `insights-context.service.ts` monta `GET /internal/sync/analytics-context`, só emissor `ai-service`); prompt e validação em `ai-service/src/modules/financial-insights/` (`financial-insight.prompt.ts`). O modelo só escolhe e redige: item com `signalId` desconhecido é descartado e `savingsAmount` (anual) vem do sinal, nunca do modelo. Tela: `InsightItem` em `finwise-hub/src/pages/Dashboard.tsx`. Contrato em `docs/superpowers/plans/2026-11-18-insights-mais-valor.md` |
| Chat com os dados ("Conversar com meus dados") | `ai-service/src/modules/chat/` (orquestrador do loop de tool calling, catálogo em `ai-service/src/modules/chat/tools/tool-catalog.ts`, limites em `chat-limits.ts`); ferramentas somente leitura em `core-finance-service/src/modules/ai-tools/` (finanças e patrimônio, este em `ai-tools.portfolio.service.ts`; `/internal/ai-tools/*`, só emissor `ai-service`, escopo validado por `resolveDataScope`); feature `ai_chat` no billing; tela `finwise-hub/src/pages/Chat.tsx` + `useChat.ts`; gateway `/ai-chat` (timeout 90s). Ferramenta nova = entrada no catálogo + endpoint de consulta com teste de escopo familiar. Ver `docs/ai-chat.md` |
| Instituições (banco, corretora) | Fonte única: `core-finance-service/src/modules/institutions/`; contas apontam por FK. Toda conta é criada com `institutionId` (obrigatório na API e nos formulários) e **nasce zerada** (a API ignora `initialBalance` na criação; o saldo vem das transações). O saldo que a pessoa informa, no cadastro (`openingBalance`, opcional, só fora de cartão) ou pelo botão "Ajustar saldo" (`POST /accounts/:id/adjust-balance`, só conta manual não arquivada), vira uma **transação de ajuste** (`exclusionReason: balance_adjustment`, fora dos totais e da cota de transações do plano), então o saldo continua vindo das transações. O serviço lança só a diferença em centavos e não repete quando já confere. Investimentos e financiamentos (mesmo banco, módulos `investments/` e `financings/` do core) guardam `institution_id` + cópia do nome em `institution`; ao renomear, a cópia é atualizada na mesma transação do rename (`institution.service.ts`). Formulários usam `InstitutionNameSelect` (sem texto livre). Investimento manual fica atrelado direto a uma conta `investment` escolhida no formulário (`InvestmentAccountSelect`, que também cria a conta; `Investment.accountId`, com FK; a instituição gravada no investimento é a da conta); no Open Finance o sync cria uma conta `investment` por conexão (`externalId: investments:<connectionId>`) e envia `accountId`. A conta guarda só o caixa (o investido vem das posições, `byAccount`), então não há dupla contagem no patrimônio; excluir conta `investment` com posições devolve 409. Aporte, resgate e rendimento são movimentos da posição (`investment_movements`): aporte/resgate com conta criam uma ponta só na conta escolhida, que conta nos totais (aporte é saída, resgate é receita), menos quando a conta é a `investment`; a conta pode ser a `investment` (caixa da corretora: transferir para ela e aportar dela não conta duas vezes; o caixa pode ficar negativo e o hub avisa), mas criar a posição não mexe no caixa; ver a skill `finance-domain-rules` |
| Categorias padrão (sistema) | Linhas `categories` com `is_system`, semeadas por migration em `core-finance-service/prisma/migrations` (a base em `20260525000001_add_categories_table`, a revisão em `20261119140000_revisao_categorias_padrao`); o admin edita pelo `admin-service` (`/internal/admin/categories` no core). Categoria nova = migration aditiva e idempotente (`WHERE NOT EXISTS`: a unique `(name, parent_id, user_id)` não protege `user_id` nulo) com `rule_type` definido (nulo deixa a despesa "sem tipo" no plano da renda). A IA recebe a árvore inteira e responde por código de subcategoria (`ai-service/src/modules/categorization/categorization.service.ts`, dicas no prompt). O fallback único é `Outros > Não Classificado` (o nome antigo `Outros/Não Classificado` ainda é aceito). PIX/TED de e para pessoa é despesa/receita comum em `PIX e Transferências`. O pagamento de fatura (débito na conta e crédito no cartão) é `PIX e Transferências > Pagamento de fatura do cartão`, e o PIX/TED para o próprio titular é `PIX e Transferências > Transferência entre contas`; a raiz não tem tipo nem `rule_type` de propósito (aceita despesa e receita e não cai em nenhuma fatia do plano da renda; em `Financeiro` a sub herdaria `FINANCIAL_GOALS`, "Futuro"). A categoria só nomeia, quem tira dos totais é a detecção de transferências (`excludedFromTotals`). Histórico: `npm run backfill:categories` (dry-run por padrão; palpites em `categorization/category-hints.ts`, planejador em `category-backfill.ts`; `--owner` manda PIX do próprio titular para `Transferência entre contas`; `--undo`). Para os próximos lançamentos nascerem certos: `npm run learn:category-rules -- --user <id> --from <arquivo do backfill>` cria regras do usuário (`categorization_rules`) dos estabelecimentos reclassificados (só se todas as linhas concordam; nunca troca regra existente; ignora chave de uma palavra vinda de descrição com `*`, porque o `merchantKey` apaga o prefixo). Depois de reclassificar, limpe do `transaction_cache` (ai-service) as entradas que contradizem a nova classificação: o cache é consultado antes da IA e guarda o nome da categoria |
| Open Finance (Pluggy) | `core-finance-service/src/modules/open-finance/`, ver `docs/open-finance.md`. **Conta conectada não aceita lançamento manual** (a sincronização duplicaria): `POST /transactions`, `/transactions/bulk`, `/transactions/recurring` e `PUT` que troca para ela devolvem 409; um só helper, `assertAccountsAcceptManualEntries` (`src/lib/account-ownership.ts`). Sync, conciliação de fatura e editar categoria/descrição de lançamento existente seguem livres. Regra recorrente que já existia numa conta depois conectada é pausada pelo job (`active: false`, sem gerar) e não pode ser retomada (409); o 409 traz `code: 'CONNECTED_ACCOUNT_MANUAL_ENTRY'`, que o hub confere em `connectedAccountRefusal`. O hub desabilita a conta nos formulários (`isConnectedAccount`, `manualEntryAccountLabel`) |
| Recuperacao de senha (usuario) | `auth-service` `POST /auth/forgot-password` e `/auth/reset-password`; Redis `pwd_reset*:{email}` (`src/lib/password-reset-code.ts`); tela `finwise-hub` `/esqueci-senha` |
| Recuperacao de senha (admin) | `admin-service` `POST /admin/auth/forgot-password` e `/admin/auth/reset-password`; Redis `admin_pwd_reset*:{email}`; sessoes encerradas via `src/lib/admin-session-revocation.ts`; tela `admin-hub` `/esqueci-senha` |
| LGPD (exportar e apagar) | `auth-service/src/modules/privacy/` orquestra; cada serviço de dados expõe `/internal/users/:id/export` e `DELETE /internal/users/:id` (notification: `POST /internal/subject-data/export\|purge`); apagamento definitivo em `auth-service/src/modules/privacy/purge.service.ts` + `src/workers/purge.worker.ts`. Novo dado pessoal em qualquer serviço precisa entrar nessas rotas (o histórico do chat, `chat_conversations`/`chat_messages`, já entra no export/purge do ai-service) |
| Confirmação de e-mail | `auth-service` `POST /auth/email-verification/send` e `/confirm`; Redis `email_verify*:{userId}` (`src/lib/email-verification-code.ts`); `emailVerified` em `/auth/me`; template `notification-service/src/templates/email-verification-code.template.ts`; faixa `finwise-hub/src/components/EmailVerificationBanner.tsx` |
| Aporte em meta que move dinheiro | `core-finance-service/src/modules/goals/goal.service.ts` (`addContribution`, `fromAccountId`) + `transactions/transfer-legs.ts` (pontas); `transactions.goal_contribution_id`. Excluir aporte ou ponta desfaz tudo; fora dos totais e do limite do plano. A origem não pode ser conta conectada nem conta `investment` (o caixa da corretora já entrou no "Futuro" quando foi transferido para ela; contar o aporte da meta de novo dobraria); conta `investment` vale como destino |
| Plano de divisão da renda (Análise) | `core-finance-service` `GET/PUT /analytics/income-plan` (`src/modules/income-plan/`, tabela `user_income_plans`, sem linha = 50-30-20); fatias em `analytics/income-buckets.ts` (subcategoria vale antes da categoria; sem tipo = `unclassified`); Futuro inclui aportes em metas e transferências para contas `investment` (`analytics/future-contributions.ts`, único lugar que lê pontas fora dos totais); tela `finwise-hub/src/pages/Analysis.tsx` + `IncomePlanDialog`; tipo da categoria no `CategoryPanel`. Ver `docs/superpowers/specs/2026-11-17-analise-plano-personalizavel-design.md` |
| Evolução do patrimônio | `core-finance-service` `GET /analytics/net-worth/history` (`src/modules/net-worth/`, gate `wealth_management`): cálculo puro em `net-worth-history.ts`; tabela `net_worth_snapshots` (uma linha por item e mês, para a visão familiar seguir o compartilhamento atual), regravada de hora em hora por `src/workers/net-worth-snapshot.worker.ts`. Conta manual nunca é gravada (o passado sai das transações); mês sem registro de investimento ou dívida devolve `null`, nunca um chute (item cadastrado depois da primeira gravação conta 0 com `estimated`). "Ajustar saldo" não é desfeito nos meses anteriores: é dinheiro que já existia. Tela: `finwise-hub/src/components/dashboard/NetWorthChart.tsx` |
| Estorno e devolução de Pix abatidos do original | `core-finance-service/src/modules/refunds/`: regras puras em `refund-matching.rules.ts` (cartão: mesma loja até 120 dias; Pix: texto de devolução até 90 dias; mesma conta, mesmo valor, um único par possível), service e rotas `/transactions/:id/refund-candidates` e `/refund-links`. Vínculo em `transaction_refunds`; `transactions.offset_amount` dos dois lados é mantido por **trigger** (migration `20261229120000`): o código nunca escreve nele, e excluir, tirar dos totais, trocar o tipo ou reduzir o valor abaixo do abatido desfaz o vínculo sozinho. O que conta nos totais é `netAmount` (`src/lib/net-amount.ts`); saldo, visão por fatura, conciliação e detecção de assinaturas usam o valor cheio. Ordem após sync e importação: estorno, transferências, alerta de orçamento (`checkInserted`). Desfazer trava o estorno (`refundLockedAt`). Histórico: `npm run backfill:refunds` (só simula por padrão). Tela: `RefundBadge` e `RefundDialog` em `finwise-hub/src/components/transactions/` |
| Previsão de caixa | `core-finance-service` `GET /analytics/cash-forecast?days=&scope=` (`src/modules/cash-forecast/`, gate `advanced_analytics`), calculada na hora. Linha certa = saldo de hoje das contas (sem cartão nem investimento) + lançamentos já feitos com data futura, fixos (`recurring_transactions`), faturas e parcelas (`card-invoices.ts`, projeção em `accounts/installment-projection.ts`), o que se repete no extrato (`recurrence-detector.ts`: 3 meses seguidos, valor até 20% diferente; cartão que não está no app aparece pelo pagamento da fatura) e financiamentos sem par na lista. Linha realista = a certa menos o gasto médio líquido de 90 dias que **não** está na lista (menos de 30 dias de histórico = nula). O mesmo compromisso vindo de dois caminhos é casado um para um em `commitment-matching.ts`. Aplicação e resgate (`investments/investment-categories.ts`) contam nos totais, mas ficam fora da média e do detector: são decisão, não gasto. O mês de cada compra do cartão é o `billingMonth` (escolhido à mão vale mais que a fatura vinculada). Vencido há até 5 dias e não pago pesa hoje. Origem nova de item precisa sair da média, senão conta duas vezes. Só `forecast_ignored_items` é gravado (por quem ignora). Tela: `finwise-hub/src/pages/Forecast.tsx` + `ForecastCard` no Dashboard |
| Investimentos nos totais | Aplicação é saída, resgate e rendimento são receita (`open-finance.mappers.ts` não os exclui; categoria em `pluggy-category-map.ts`; ponta de posição em `investment-movement.service.ts`). Histórico: `npm run backfill:investments`. Ver `docs/superpowers/specs/2026-12-25-investimentos-nos-totais-design.md` |
| Transferências fora dos totais | Flag `Transaction.excludedFromTotals` (filtro `COUNTED_IN_TOTALS`, `core-finance-service/src/lib/account-balance.ts`) + motivo `exclusionReason`. Detecção de transferências entre contas próprias em `core-finance-service/src/modules/transfer-detection/` (regras puras em `transfer-detection.rules.ts`: pareamento só com indício e 1:1, fatura exige também o texto de pagamento no lado do cartão, nome do titular nunca marca sozinho; service com sugestões, travas `detectionLockedAt` e desfazer; perna de sugestão pendente nunca vira automática; lado que o banco já excluiu sem par serve de referência e só o outro é marcado, com `pairedTransactionId` de mão única; remoção pelo banco, pela conexão ou pelo arquivo importado solta a parceira com `releasePartners`, sem trava; rotas `/transactions/transfer-suggestions`). Roda após sync/webhook do Open Finance e importação. A palavra do usuário vale por transação. Histórico: `npm run backfill:transfers` (dry-run por padrão). Guarda contra soma sem filtro: `src/lib/totals-filter-guard.test.ts` (consulta nova que soma dinheiro precisa do filtro ou da anotação `// totals-filter: nao-se-aplica (motivo)`). Tela: faixa e diálogo em `finwise-hub/src/pages/Transactions.tsx` + `TransferSuggestionsDialog`. Ver `docs/superpowers/specs/2026-11-19-transferencias-fora-dos-totais-design.md` |
| Mês da fatura do cartão (`billing_month`) | `Transaction.billingMonth` = dia 1 do mês em que a fatura **vence**; nulo = vale `transactionDate`. Regra em `core-finance-service/src/modules/accounts/card-cycle.ts` + `card-billing.ts` (espelho em `finwise-hub/src/lib/billing-month.ts`); filtro mensal único em `src/lib/competence-month.ts`. Fontes: fatura vinculada, `billingDate` informado (fora do Open Finance), data da compra; `billForecastDate` não é confiável. O ciclo (`closingDay`/`dueDay`) vale em cartão manual e conectado, e salvá-lo recalcula o histórico (`npm run backfill:billing-month`). No chat, meses inteiros contam por competência e intervalo parcial pela data da compra. A pessoa pode mover uma transação de fatura na edição ("Mês da fatura", `billing_month_locked_at`): nada automático desfaz. O que segue por `transactionDate` está na skill `finance-domain-rules` |
| Exportar transações (CSV) | `core-finance-service` `GET /transactions/export` (`src/lib/csv.ts`, `transaction-csv.ts`); `finwise-hub` `useExportTransactions` + `api.download` |
| Templates de e-mail de senha | `notification-service/src/templates/password-reset-code.template.ts` e `password-changed.template.ts` |
| Cache invalidation | `auth-service/src/workers/billing-events.worker.ts` |
| Schema do banco (usuario) | `auth-service/prisma/schema.prisma` |
| Categorias padrao | `admin-service/src/modules/default-categories/` |
| Paginas publicas e SEO | Registro em `finwise-hub/src/seo/public-pages.ts`; pre-renderizacao no build (`finwise-hub/scripts/prerender.mjs`); `npm run seo:check` no CI |
| URL publica e indexacao | `SITE_URL` e `SEO_INDEXABLE` (so `true` em producao) no servico `finwise-hub`; ver `docs/ci-cd.md` secao 3.2 |

## Orientacao para Agentes

Para trabalho entre projetos, leia os AGENTS.md dos subprojetos relevantes.
Para trabalho em um unico projeto, leia apenas o `AGENTS.md` dele e as skills que a tarefa pede.

Evite carregar multiplos AGENTS.md sem necessidade — carregue apenas o do projeto onde a tarefa ocorre.

## Agentes, skills e fluxo de desenvolvimento

Tudo fica em `.claude/` nesta raiz, porque as sessões começam aqui. O Claude Code só carrega agents
e skills do `.claude/` da pasta onde a sessão começa. Os subprojetos não têm `.claude/agents`
nem `.claude/skills` (a antiga pasta .agents dos hubs foi migrada para cá).

| Agent (`.claude/agents/`) | Papel | Edita? |
|---|---|---|
| `backend-implementer` | Feature ou correção nos 7 serviços, com TDD | sim |
| `frontend-implementer` | Feature ou correção no finwise-hub ou admin-hub, com TDD | sim |
| `test-engineer` | Testes, lacunas de cobertura, teste que reproduz bug (Sonnet) | sim (só testes) |
| `code-reviewer` | Bugs, contratos entre serviços, domínio, migrations, qualidade dos testes | não |
| `security-reviewer` | Auth, JWT interno, gates, ownership, rate limit, logs, uploads | não |
| `qa-engineer` | E2E do Playwright e exploratório no navegador (Chrome DevTools MCP) (Sonnet) | não |

| Skill (`.claude/skills/`) | Quando |
|---|---|
| `dev-workflow` | Começo de feature ou correção não trivial: fluxo com os agents e as skills do superpowers |
| `pre-commit` | Antes de commitar ou abrir PR: `node .claude/scripts/check-affected.mjs` + checklist |
| `backend-module`, `backend-testing`, `prisma-safe-change`, `redis-streams-worker` | Backend em geral |
| `finance-domain-rules`, `ai-json-workflow`, `file-import-workflow`, `lgpd-privacy` | Domínio |
| `frontend-hooks`, `frontend-pages`, `frontend-testing` | Hubs |
| `security-review`, `ops-quality` | Transversais |
| `agent-governance` | Mexer em agents, skills, hooks ou AGENTS.md |

Hooks (`.claude/settings.json`): ESLint no arquivo editado (PostToolUse) e `tsc --noEmit` nos projetos
com `.ts` alterado ao fim do turno (Stop). Nos hubs, o typecheck só reprova erros nos arquivos
alterados. Depois de mexer em qualquer arquivo de contexto, rode `node scripts/check-agent-context.mjs`.
