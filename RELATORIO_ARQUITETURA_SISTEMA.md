# Relatório de arquitetura, confiabilidade e segurança

Criado em: 2026-05-30
Última revisão: **2026-11-17** (reescrita consolidada sobre a revisão de 2026-10-13; cobre os 125 commits de 2026-10-13 a 2026-11-17)

Escopo: `finwise-hub`, `admin-hub`, `auth-service`, `billing-service`, `core-finance-service`, `admin-service`, `ai-service`, `notification-service`, `docker/`, `.github/workflows/`, `e2e/` e `AGENTS.md` raiz.

> Método desta revisão: leitura do código na branch `feat/conciliacao-fatura` (que contém a `main` local), `git log` desde 2026-10-13, `docs/analise-design-produto.md` (ondas 1 a 7), `docs/ai-chat.md`, `docs/open-finance.md` e os workflows. **Não foram reexecutados** builds, suítes de teste nem `npm audit`; números de teste/cobertura abaixo são os últimos medidos (com a data) ou contagem de arquivos.

---

## 1. Sumário executivo

Desde outubro o sistema ganhou três peças de arquitetura novas e fechou o maior gap legal:

- **LGPD federada (fechado):** exportação reúne os 5 serviços de dados e o apagamento definitivo roda por worker no `auth-service` (seção 3). Era o P1 principal da revisão anterior.
- **Notificações por Redis Stream assinado:** os produtores não chamam mais o `notification-service` por HTTP; publicam em `notifications.requests` com assinatura Ed25519.
- **Chat com os dados:** loop de tool calling no `ai-service` sobre ferramentas somente leitura no `core-finance` (inclui patrimônio), com escopo familiar revalidado no serviço dono do dado.
- **Open Finance (Pluggy)** com sincronização, cooldown e adoção na conciliação; **conciliação de fatura** (xlsx/csv) e **visão por fatura** do cartão.

O que segue aberto de relevante:

1. **Pagamentos:** `PAYMENTS_ENABLED` desligado; I4 (webhook `FAILED` nunca reprocessado) e I5 (troca de plano pago cobra em dobro) **confirmados no código**; nunca houve rodada ao vivo com gateway.
2. **Observabilidade:** os 7 `/health` continuam devolvendo `status: 'ok'` fixo; sem liveness/readiness.
3. **Contratos copiados entre serviços:** além de `feature-keys` (agora 4 cópias **todas diferentes**), surgiram `merchant-key.ts` (ai ↔ core) e `notification-service.client.ts` em 4 serviços.
4. **Integração de branches:** 9 commits não estão em `origin/main`, entre eles o chat com os dados, a conciliação e a visão por fatura (seção 5).
5. **Cobertura do `finwise-hub`:** o gate efetivo é 74%/76%, não 90%.

### Nota geral

Qualitativamente o patamar subiu: o principal risco legal (LGPD) saiu da lista e a comunicação assíncrona ficou mais robusta. O teto agora é dado por pagamentos nunca provados ao vivo, health checks falsos e pela quantidade de trabalho fora da `main`. Recalcular uma nota numérica só depois de rodar a suíte completa.

---

## 2. Estado atual do sistema

### 2.1 Topologia

| Camada | Componentes |
|---|---|
| Frontends | `finwise-hub` (React 18, :8080), `admin-hub` (React 19, :8081); novo visual e marca "fw" aplicados em 2026-11-13 |
| Gateway | Nginx (:9000 dev; prod `app.*` com API em `/api` e `admin.*`), rotas em `docker/nginx/api-routes.conf`; rota sem dono = 404 JSON. Timeouts próprios: upload/faturas 60 s, `/ai-insights` 60 s, `/ai-chat` 90 s (95 s em prod) |
| Backends | `auth` :3001, `core-finance` :3002, `billing` :3003, `ai` :3004, `notification` :3006, `admin` :4001 (Fastify 5 + Prisma 7 + Postgres + Zod + Jest) |
| Assíncrono | Redis Streams: `billing.plan_updated`, `notifications.requests` (pedido assinado Ed25519, XREADGROUP + XAUTOCLAIM), `notifications.delivery_requests` (entrega com retry), categorização/insights do ai-service |
| Jobs | worker horário de purge LGPD (auth), lembrete de fim de trial (billing), lançamentos fixos/parcelados (core-finance), retenção do chat (ai) |
| Rede em produção | segmentada em `edge` / `backend` / `egress` |
| Confiança entre serviços | JWT interno Ed25519 com chave privada por serviço, `iss`/`aud`/`exp` 90 s e allowlist de emissor por rota |

### 2.2 IA

- Provedores do `ai-service`: **Gemini, Anthropic, OpenRouter e LM Studio**, na ordem de `AI_PROVIDERS` (default `gemini,lmstudio`), com fallback no `AIAdapter` e credencial validada no `env.ts`. LM Studio no lugar do Ollama desde 2026-11-14 (cliente `openai-compatible.ts`, JSON por mensagem de sistema, remoção de `<think>`); em 2026-11-17 o modelo padrão passou a `qwen/qwen3.5-9b` com configuração de esforço de raciocínio.
- Todas as chamadas de provedor e os clients HTTP do ai-service usam `AbortSignal` (fecha o antigo M3).
- **Categorização com aprendizado** (2026-11-14): regras do usuário primeiro, IA depois; origem e confiança gravadas; fila "A revisar" e "aplicar às parecidas". Lote com cache lido, blocos e máscara de dados pessoais antes de mandar ao provedor.
- **Chat com os dados** (`ai-service/src/modules/chat/`, `docs/ai-chat.md`): a IA escolhe ferramentas tipadas `.strict()`, o código calcula os números; o `scope` vem do pedido do front e é revalidado por `resolveDataScope` no serviço de dados (`/internal/ai-tools/*`, só emissor `ai-service`). Resultado das ferramentas não é persistido (só `tool_trace`), retenção de 90 dias, limite diário, feature `ai_chat` com migration no billing. Recusa assunto fora de finanças é **regra de prompt, não barreira**.

### 2.3 Domínio de dados (core-finance)

- **Instituição → Contas:** instituição é fonte única no core; toda conta nasce com `institutionId` e saldo zerado (vem das transações). Investimento manual atrelado a uma conta `investment` (FK); investimentos e financiamentos guardam `institutionId` + cópia do nome, atualizada na mesma transação do rename. Excluir conta `investment` com posições responde 409 (contagem local). O `wealth-service` foi aposentado em 2026-11-19 e o patrimônio vive em `modules/investments/` e `modules/financings/` do core.
- **Modelo financeiro** (2026-11-14/15): transferência (`transfer_group_id`, duas pontas fora dos totais), lançamentos fixos e parcelados (`recurring_transactions`, claim idempotente entre réplicas), orçamento por versões mensais (`effective-budgets.ts`), aporte em meta que move dinheiro (`goal_contribution_id`), medidor de uso (`GET /usage`, mesma contagem do bloqueio), exportação CSV com proteção contra injeção de fórmula.
- **Cartão de crédito:** detalhes do cartão, estatísticas no painel, pagamento de fatura fora do saldo da conta (`exclude_card_payments_from_account`), visão "por fatura" e conciliação com arquivo do banco (`modules/reconciliation/`, `statement_data_source`). Na branch `fix/mes-pela-data-da-compra` o mês passa a ser a data da compra.
- **Open Finance** (`modules/open-finance/`, `docs/open-finance.md`): Pluggy atrás de `OPEN_FINANCE_ENABLED` (prod assume `true` por padrão desde 2026-11-13), sync sob demanda com cooldown, conta `investment` por conexão. Limite da Pluggy: faturas antigas do Itaú não fecham.
- Migrations do core desde outubro: 11, todas aditivas.

### 2.4 Pipeline

- `ci.yml`: filtro de projetos afetados (refeito em 2026-11-13), lint, `ci-service` (matrix, cobertura), `integration` (Podman/WireMock), `ci-frontend` (cobertura + budget de bundle), `npm run seo:check` e **`ci-gate`** como único required check.
- `cd.yml`: agora também filtra os projetos afetados; build único `sha-<short>`, staging → smoke → produção com aprovação → rollback automático. Dispara em PR fechado na `main`.
- `security.yml` e `codeql.yml`: **os gatilhos agendados foram removidos em 2026-11-13**; rodam em PR/push (inclusive `release/*`). O Trivy respeita a severidade declarada e há achados herdados silenciados no Gitleaks (`d384d2d`, `c559b7c`).
- Regra mantida: migrations aditivas (expand/contract), actions pinadas por SHA.

---

## 3. Marcos resolvidos

### 3.1 Desde a revisão de 2026-10-13

| Data | Marco | Resultado |
|---|---|---|
| 2026-10-13 | Instituição como pai das contas, modo privacidade e `FormDialog` nos 2 hubs | Mergeados na `main` (eram os 3 commits locais da revisão anterior) |
| 2026-11-05/11 | Open Finance via Pluggy + painel de conexões + sync com cooldown | Seção 2.3 |
| 2026-11-12 | Recuperação de senha por código (usuário e admin), código em 6 caixas | Redis `pwd_reset*` / `admin_pwd_reset*`, sessões do admin encerradas |
| 2026-11-12 | **Notificações por Redis Stream assinado** no lugar de HTTP; teste de intake contra Redis/Postgres/SMTP reais | `notification-service/src/workers/intake.worker.ts` |
| 2026-11-12 | CVEs do gate do Trivy (fast-jwt, brace-expansion, busboy) nos backends | Gate verde |
| 2026-11-12 | Jest travando no CI do auth-service; build de imagens do CD | Corrigidos |
| 2026-11-13 | SEO técnico: páginas públicas registradas e pré-renderizadas, `SITE_URL`/`SEO_INDEXABLE` | `finwise-hub/src/seo/public-pages.ts` |
| 2026-11-13 | CD com filtro de projetos afetados | `cd.yml` |
| 2026-11-14 | Categorização com aprendizado e fila de revisão | Seção 2.2 |
| 2026-11-14 | Fallback local de IA Ollama → LM Studio | Seção 2.2 |
| 2026-11-14 | **LGPD federada**: export em core-finance, billing, wealth, ai e notification (falha inteira se um falhar), apagamento definitivo por `PurgeService` + worker horário, cancelamento da assinatura antes de excluir (503 se o billing falhar), arquivos de exportação vencidos removidos | Fecha o P1 de 2026-09-23. Faturas/eventos de pagamento retidos (fiscal); `admin-service` fora por decisão (dados de operadores) |
| 2026-11-14 | Confirmação de e-mail por código (lembrete, não bloqueio) | `users.email_verified_at` aditiva |
| 2026-11-14 | Modelo financeiro: transferência, recorrência/parcelas, orçamento por versões, painel por mês, CSV, medidor de uso | Ondas 3–5 em `docs/analise-design-produto.md` |
| 2026-11-15 | Aporte em meta que move dinheiro; ferramentas de IA somente leitura; chat com os dados | Chat só em branch (seção 5) |
| 2026-11-16 | Visão por fatura e conciliação de fatura | Só em branch (seção 5) |
| 2026-11-19 | **`wealth-service` aposentado**: investimentos e financiamentos migraram para o `core-finance-service` (cutover local), serviço, CI, compose e scripts removidos | `docs/superpowers/plans/2026-11-17-unificar-wealth-no-core-finance.md`; descarte do `wealth_db` e das chaves em produção é manual |

### 3.2 Pendências da revisão anterior que deixaram de ser pendências

- **P1 LGPD** (export não federado, sem purge): resolvido em 2026-11-14 (acima).
- **M3** (`AbortSignal` nas chamadas de IA): todos os clients do ai-service passam `signal`.
- **I2 em parte** (upload com IA cortado em 15 s): o client core→ai usa 45 s na categorização e o gateway dá 60 s a `/transactions/upload` e `/invoices`. O risco de retry duplicar a importação **não** foi tratado (sem chave de deduplicação).
- **Rotas `/internal/insights` sem chamador:** marcadas como superadas e restritas, mas ainda presentes (remover).
- **Dashboard de MRR/churn "inexistente"**: a revisão anterior errou. `admin-hub` já mostra MRR, assinantes, churn, ARPU e LTV via `billing-service /internal/admin/metrics`. O que falta é funil/ativação/conversão de trial (ver relatório de negócio).
- **Atualizar `AGENTS.md` raiz** com provedores de IA: feito.
- **Arquivos soltos na raiz** (`analyze_with_claude.sh`, `claude_analysis_prompt_*.txt`, `RELATORIO_CONSOLIDADO_ULTIMO_MES.md`): não existem mais.

### 3.3 Marcos anteriores (até 2026-10-13)

| Data | Marco |
|---|---|
| 2026-05-29 | Cobertura unitária ≥90% e integração por jornadas (Podman/WireMock) nos microsserviços |
| 2026-05/06 | P0: build de `billing`/`wealth`, Compose só com infra, segredo hardcoded removido |
| 2026-06-01/02 | Access token em memória + refresh em cookie HttpOnly; loop de refresh corrigido; defaults inseguros com fail-fast |
| 2026-06-03 | Code splitting + budget de bundle no CI |
| 2026-09-10 | JWT interno de curta duração; containers non-root; 0 vulnerabilidades `high` |
| 2026-09-11 | Monorepo + CI/CD; billing real atrás de `PAYMENTS_ENABLED` |
| 2026-09-23 | Remoção do `backend/` legado; segmentação de redes em prod |
| 2026-09-24/27 | E2E funcional (Playwright) e pentest com 15 achados + C1–C3/I1–I5 corrigidos e retestados; JWT interno Ed25519 por serviço |
| 2026-10-03/04 | Stryker em `billing` e `wealth` |
| 2026-10-13 | CI pós-Dependabot corrigido; provedores Anthropic/OpenRouter |

---

## 4. Pendências abertas (priorizadas)

### P1 — Itens que bloqueiam ligar `PAYMENTS_ENABLED`

Fonte: `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md`, conferido no código em 2026-11-17.

- **I3** — tratado no produto: o downgrade agora passa por diálogo único e quem paga pelo gateway sai ao fim do período (onda 2). Falta validar ao vivo.
- **I4 (aberto)** — `payment.service.ts` grava o evento com `providerEventId` único; na reentrega, o erro de unicidade devolve 200 **mesmo se o registro estiver `FAILED`**. Usuário cobrado fica sem acesso.
- **I5 (aberto)** — `createCheckout` não cancela a assinatura anterior no gateway; o `checkout.completed` só sobrescreve `providerSubscriptionId`. Os eventos da assinatura antiga passam a ser ignorados (`não é a atual`), mas ela **continua cobrando**.
- Bug 13 (`invoice.period_end` do item, não da assinatura) e M1 (404 do Mercado Pago = "já cancelada") seguem sem confirmação.
- Nenhuma rodada ao vivo com Stripe/Mercado Pago; bugs 1/3/4 do E2E seguem `@bug`.

### P1 — Integração do trabalho fora da `main`

Ver seção 5. Quanto mais tempo o chat, a conciliação e a visão por fatura ficam fora, maior o risco de conflito em `transactions`, `accounts` e `open-finance`, que são os módulos mais mexidos.

### P2 — Observabilidade

- Os 6 `/health` devolvem `status: 'ok'` fixo (o auth inclui o status do Redis, mas sem mudar o `status`). Sem `/health/live` e `/health/ready`, sem métricas uniformes.
- **M4 (aberto):** `createServiceLogger` resolve o logger na hora da chamada (`loggerInstance ?? pino({ enabled: false })`); módulos que criam o logger no carregamento, como `core-finance data-scope.ts`, ficam com logger desligado.
- Workers de stream sem encerramento gracioso. Agora há mais deles (intake de notificações, purge, recorrência, trial, retenção do chat); um deploy no meio de um ciclo depende só da idempotência de cada um.
- Sem métricas de uso/custo do chat por provedor (tokens, latência, taxa de recusa).

### P2 — Contratos compartilhados sem governança

- `feature-keys.ts` em 4 serviços, **agora com 4 hashes diferentes** (em outubro `billing` e `core-finance` eram iguais). O billing tem `AI_CHAT` e `OPEN_FINANCE_CONNECTIONS`; os demais têm subconjuntos. Sem teste que detecte divergência (M8).
- `merchant-key.ts` espelhado em `ai-service` e `core-finance-service` ("mantenha iguais", segundo o `AGENTS.md`), também sem teste.
- `notification-service.client.ts` em 4 serviços (`admin` entrou); `billing` e `core-finance` idênticos, `auth` e `admin` diferentes.
- `accounts_active` e `goals_active` seguem **só no `seed.ts`** do billing; `ai_chat` e `wealth_management` já têm migration. Banco criado só com `migrate deploy` fica sem os limites de contas e metas.
- Recomendação: um teste de CI por contrato (subconjunto de `feature-keys` contra o billing, hash de `merchant-key.ts`) antes de pensar em pacote `contracts/`.

### P2 — Migração Instituição → Contas (fase 4, *contract*)

Ainda pendente. No core, `Account.institutionName` existe e é usado em 7 pontos de `src/`, e `Investment.institution` (texto, cópia do nome) convive com `institutionId`. Fazer em PR/migration destrutiva separada. O `wealth-service` e o script de migração de instituições já saíram.

### P2 — Frontend e qualidade

- **Gate de cobertura do `finwise-hub` é 74% statements / 76% lines** (`vitest.config.ts`), não 90%. Último valor medido: 86,7% / 88,6% (2026-11-14). Subir o gate para o valor atual evita regressão sem esperar chegar a 90%.
- `admin-hub` exige 90% mas tem só 14 arquivos de teste (finwise-hub: 129).
- Tipo `Insight` com `'general'` em vez de `'tip'`: não encontrado mais no front (conferir e fechar).
- `POST /ai-insights/generate` com cota do Gemini estourada: sem tratamento específico de 503 encontrado (os 503 existentes são de consentimento/plano).
- Upload com IA: retry do usuário após timeout ainda pode duplicar a importação.

### P2 — Chat com os dados (novo)

- Recusa de assunto fora de finanças é regra de prompt; precisa de teste adversarial e de revisão antes de abrir para todos os planos.
- Cada ferramenta nova exige entrada no catálogo + endpoint com teste de escopo familiar; sem esse teste, um `scope` mal validado vaza dado de outro membro.
- Custo: limite diário por usuário (`AI_CHAT_DAILY_LIMIT`), mas sem teto de gasto global por provedor.
- LM Studio: carregar um modelo por vez (memória da máquina de dev).

### P3 — Segurança: riscos residuais aceitos

- JWT interno sem `jti` (janela de replay de 90 s). Os pedidos de notificação no Stream também são assinados; conferir se o consumidor rejeita reentrega antiga além da idempotência.
- Bloqueio de `/internal/*` por roteamento do gateway; barreira de rede depende da segmentação em prod.
- Pentest — **não retestados ao vivo**: achado 6 (cache de IA por tenant), achado 11 (magic bytes do avatar).
- Checklist do operador: seed do admin sem senha padrão; rotacionar a anon key do Supabase do histórico; `GATEWAY_TRUSTED_PROXIES`; chaves Ed25519 por `scripts/generate-internal-keys.mjs`; credenciais Pluggy; `VITE_SUPPORT_EMAIL` como build arg no `cd.yml`.
- Achados do Gitleaks silenciados para `d384d2d` e `c559b7c`: confirmar que o que vazou foi rotacionado.
- Com os gatilhos agendados removidos, uma CVE nova em dependência parada só aparece no próximo PR que tocar o projeto.

### P3 — Decisão pendente: mutation testing

Stryker em `billing`, sem gate. Decidir se vira gate ou fica pontual.

### P3 — Higiene do repositório

- `main` local está 3 commits à frente de `origin/main` (cartão de crédito: `4d95298`, `d1f06ae`, `373b91f`) sem push.
- Branches de Dependabot e `origin/ccr-*` antigas no remoto; podar as já mergeadas.
- Docs soltas de diagnóstico (`docs/ci-filter-fix.md`, `docs/test-ci-filter-correction.md`) poderiam ir para `docs/ci-cd.md`.

---

## 5. Trabalho em andamento / não integrado

| Branch | Commits fora da `main` | Conteúdo | Falta |
|---|---|---|---|
| `main` (local) | 3, sem push | Detalhes e estatísticas do cartão de crédito, patrimônio no painel | Push / PR |
| `feat/chat-com-dados` (no remoto) | 3 | Ferramentas de IA do wealth, chat com os dados, recusa fora de finanças, instituições gerenciáveis e conta de investimento atrelada | PR, hardening (seção 4) |
| `fix/mes-pela-data-da-compra` | +1 sobre a anterior | Mês pela data da compra, visão "por fatura" do cartão | PR |
| `feat/conciliacao-fatura` (atual) | +2 sobre a anterior | Conciliação de fatura (xlsx/csv), LM Studio `qwen3.5-9b` | Validar setembro/2026 com planilha real, PR |

As branches estão empilhadas (cada uma contém a anterior); dá para abrir um PR por branch em sequência ou um só da `feat/conciliacao-fatura`. Diff total contra a `main`: 220 arquivos, ~15 mil linhas.

---

## 6. Evidências de qualidade (últimas medições)

| Item | Último valor | Data | Observação |
|---|---|---|---|
| CVEs no gate do Trivy | 0 acima da severidade declarada | 2026-11-12 | Após correção de fast-jwt/brace-expansion/busboy |
| Testes unitários (pentest) | admin 161, auth 242, billing 334, wealth 156 | 2026-09-27 | Não recontados |
| `finwise-hub` | 86,7% statements / 88,6% lines | 2026-11-14 | Gate configurado em 74/76 |
| `admin-hub` | 90,8% statements | 2026-09-10 | Gate 90 |
| Bundle inicial (gzip) | finwise-hub ~152 KB (teto 165); admin-hub ~140 KB (teto 155) | 2026-09-11 | Remedir após o novo visual |
| Arquivos de teste | finwise-hub 129, admin-hub 14, auth 50, billing 42, core-finance 104, wealth 35, admin 35, ai 46, notification 50 | 2026-11-17 | Em 2026-10-13: 69, 6, 40, 37, 57, 28, 31, 37, 35 |

---

## 7. Plano recomendado

**Próximo ciclo (integrar e provar)**
1. Push da `main` local e PR das branches empilhadas (chat → mês pela compra → conciliação), com a conciliação validada contra a planilha real.
2. Fechar I4 (reprocessar evento `FAILED` na reentrega) e I5 (cancelar a assinatura anterior no checkout) e fazer a rodada ao vivo com Stripe antes de ligar `PAYMENTS_ENABLED`.
3. `/health/live` e `/health/ready` reais nos 7 backends e correção do M4.

**Ciclo seguinte (contratos e escala)**
4. Testes de divergência de `feature-keys` e `merchant-key`; migration para `accounts_active`/`goals_active`.
5. Fase 4 da migração Instituição → Contas (PR destrutivo separado).
6. Hardening do chat: testes adversariais, teto de custo por provedor, métricas de uso.
7. Subir o gate de cobertura do `finwise-hub` para o valor atual; ampliar testes do `admin-hub`.
8. Deduplicação de importação no retry do upload; 503 no esgotamento de cota de IA; remover `/internal/insights`.
9. Reativar uma varredura agendada de segurança (semanal) para projetos sem PR.

---

## 8. Referências

- `docs/ci-cd.md` — pipeline
- `docs/stack-runtime.md` — subir a stack (Podman local, Docker nas sessões de agente)
- `docs/ai-chat.md` — chat com os dados
- `docs/open-finance.md` — Pluggy
- `docs/analise-design-produto.md` — ondas de produto 1 a 7 (2026-11-14/15)
- `docs/security/pentest-2026-09-26/` — pentest
- `docs/e2e-impacto.md` — impacto do E2E
- `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md` — pendências de pagamentos
- `RELATORIO_NEGOCIO_PRODUTO.md` — negócio e produto
