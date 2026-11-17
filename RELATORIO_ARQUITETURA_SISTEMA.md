# Relatório de arquitetura, confiabilidade e segurança

Criado em: 2026-05-30
Última revisão: **2026-10-13** (reescrita consolidada; o histórico de revisões anteriores — 06-03, 09-10, 09-23, 09-24 — está resumido na seção "Marcos resolvidos")
Atualização pontual: **2026-11-14** — fallback local de IA trocado de Ollama para LM Studio (seção 2.2)

Escopo: `finwise-hub`, `admin-hub`, `auth-service`, `billing-service`, `core-finance-service`, `wealth-service`, `admin-service`, `ai-service`, `notification-service`, `docker/`, `.github/workflows/`, `e2e/` e `AGENTS.md` raiz.

> Método desta revisão: leitura do código atual, `git log` desde 2026-09-24, relatório de pentest, planos de pendências e os workflows de CI/CD. **Não foram reexecutados** builds, suítes de teste nem `npm audit` nesta revisão — números de teste/cobertura/vulnerabilidades abaixo são os últimos medidos (com a data), não uma nova medição.

---

## 1. Sumário executivo

O sistema mudou de natureza desde maio. Os P0/P1 originais (build quebrado, segredos, tokens em `localStorage`, auth entre serviços, root nos containers, CVEs) estão **todos resolvidos**, o monolito legado foi removido, o monorepo ganhou pipeline CI/CD completo e passou por E2E funcional e por um pentest autorizado cujos 15 achados foram corrigidos e retestados ao vivo.

O que resta de relevante se concentra em quatro frentes:

1. **Conformidade (LGPD):** exportação de dados não é federada e **não existe purge** de conta excluída. É o principal gap *funcional/legal* aberto.
2. **Monetização:** `PAYMENTS_ENABLED` segue desligado; há 3 itens que bloqueiam ligá-lo (I3/I4/I5) e nunca houve prova ao vivo com gateway real.
3. **Observabilidade:** `/health` ainda devolve `status: ok` fixo; sem liveness/readiness nem métricas.
4. **Débito de governança de contrato e de migração:** chaves de feature copiadas em 4 serviços e a fase 4 (contract) da migração Instituição→Contas.

Há ainda trabalho **sem merge** na `main` (3 commits locais à frente de `origin/main`): instituição como pai das contas, modo privacidade e `FormDialog` (ver seção 5).

### Nota geral

A nota "7,5/10" de junho continuava no relatório sem reavaliação. **Reavaliação qualitativa (não numérica, ver ressalva do método acima):** o conjunto subiu de patamar em segurança, CI/CD e testes; o teto hoje é limitado por LGPD/purge, observabilidade e por o fluxo de pagamento nunca ter rodado contra um gateway real. Recomenda-se recalcular a nota após rodar a suíte completa e fechar os itens P1 da seção 4.

---

## 2. Estado atual do sistema

### 2.1 Topologia

| Camada | Componentes |
|---|---|
| Frontends | `finwise-hub` (React 18, :8080), `admin-hub` (React 19, :8081) |
| Gateway | Nginx (:9000 dev; prod em `app.*` com API em `/api` e `admin.*`), rotas em `docker/nginx/api-routes.conf`; rota sem dono responde 404 JSON |
| Backends | `auth` :3001, `core-finance` :3002, `billing` :3003, `ai` :3004, `wealth` :3005, `notification` :3006, `admin` :4001 (todos Fastify 5 + Prisma 7 + Postgres + Zod + Jest) |
| Assíncrono | Redis Streams (`billing.plan_updated`, `notifications.delivery_requests`, categorização/insights do ai-service) |
| Rede em produção | segmentada em `edge` / `backend` / `egress` |
| Confiança entre serviços | JWT interno **Ed25519, chave privada por serviço**, com `iss`/`aud`/`exp` (90 s) e allowlist de emissores por rota |

### 2.2 IA

Provedores do `ai-service`: **Gemini, Anthropic, OpenRouter e LM Studio**, tentados na ordem de `AI_PROVIDERS` (default `gemini,lmstudio`) com fallback no `AIAdapter`. Cada provedor listado exige sua credencial (validado no `superRefine` de `env.ts`). Há timeout por provedor (25 s) e consentimento de IA obrigatório (`ai-consent.ts`) nos fluxos públicos e internos.

- **Anthropic e OpenRouter** desde 2026-10-13 (`ai-service/src/lib/anthropic.ts`, `openrouter.ts`).
- **LM Studio** desde 2026-11-14, no lugar do Ollama, como fallback local. Ele expõe uma API compatível com OpenAI (`/v1/chat/completions`), então OpenRouter e LM Studio usam o mesmo cliente `fetch` (`ai-service/src/lib/openai-compatible.ts`); o pacote `ollama` saiu e nenhum SDK entrou. Configuração: `LMSTUDIO_BASE_URL`, `LMSTUDIO_MODEL` (default `qwen/qwen3.5-9b`; Gemma 4 trocando o id) e `LMSTUDIO_API_KEY` opcional. Como o LM Studio recusa `response_format: json_object`, o JSON é pedido por mensagem de sistema; blocos `<think>` de modelos de raciocínio (Qwen3) são removidos. `ollama` em `AI_PROVIDERS` agora impede o boot (provedor desconhecido). Passo a passo em `docs/stack-runtime.md`.
- O `core-finance-service` não chama provedor de IA diretamente (delega ao `ai-service`); as variáveis `OLLAMA_*`/`AI_PROVIDERS` que restavam nos arquivos de dev dele foram removidas. O `AGENTS.md` raiz já reflete os provedores atuais.

### 2.3 Domínio de dados

- **Instituição → Contas** (`core-finance`): `Institution` + `Account.institutionId`, migration `20261013120000_add_institutions` com backfill, rota `/institutions` no gateway (plano grátis). `Account.institutionName` ainda existe (fase de *expand*).
- Visão familiar (`scope self/family/membro`, `sharedWithFamily`), metas, contas/cartões, onboarding guiado, notificações transacionais por e-mail, billing real atrás de flag — todos implementados (ver memórias do projeto e relatório de negócio).
- Feature gates centralizados em `billing-service/src/lib/feature-keys.ts`; `wealth_management` (PRO/FAMILY) protege o patrimônio com 402 (sem retry) e 503.

### 2.4 Pipeline

- `ci.yml`: detecta projetos afetados (`changes`), `lint`, `ci-service` (matrix, `test:coverage` com gate 90%), `integration` (Podman/WireMock por serviço, com Redis/Postgres), `ci-frontend` (cobertura + budget de bundle) e **`ci-gate`** como único required check.
- `cd.yml`: constrói cada imagem uma vez (`sha-<short>`), `release/*` → staging → smoke → release candidata; `main` → aprovação manual → produção → smoke → **rollback automático** se falhar.
- `security.yml` (diário): Gitleaks, Trivy por projeto, `actionlint` com checksum e exigência de actions pinadas por SHA. `codeql.yml` separado.
- Regras: migrations **aditivas** (expand/contract) porque o rollback reverte imagem, não banco.

---

## 3. Marcos resolvidos

Ordem cronológica. Detalhes de implementação ficam nos commits/planos citados.

| Data | Marco | Resultado |
|---|---|---|
| 2026-05-29 | Cobertura unitária ≥90% e testes de integração por jornadas (Podman/WireMock) nos microsserviços | Mantido hoje no CI (`ci-service` + `integration`) |
| 2026-05/06 | **P0**: `billing`/`wealth` compilando, Compose central só com infra, segredo hardcoded removido, Dockerfile do `admin-service` | Build OK em todos |
| 2026-06-01/02 | Tokens fora do `localStorage`: access token em memória + refresh em cookie HttpOnly/Secure/SameSite=Lax (`refresh_token` / `admin_refresh_token`) | Atenção: `Secure` exige HTTPS fora de `production`-like |
| 2026-06-02 | Loop infinito de refresh em `api.ts` (OOM da suíte e travamento de aba) | Guard `isRetry` + teste de regressão |
| 2026-06-02 | Defaults inseguros (`SERVICE_TOKEN`, `CORS_ORIGIN='*'`, `GEMINI_API_KEY`) | Obrigatórios com fail-fast |
| 2026-06-03 | Bundles grandes | Code splitting + vendor chunks + budget no CI (finwise-hub ~152 KB/165 KB; admin-hub ~140 KB/155 KB gzip) |
| 2026-09-10 | Auth service-to-service: token estático → JWT interno de curta duração + `requireInternalIssuer` nas rotas admin | Corte limpo, sem período de aceite duplo |
| 2026-09-10 | Docker non-root (`USER node` nos 7 backends; `nginx-unprivileged` nos 2 frontends) | Confirmado em código |
| 2026-09-10 | Vulnerabilidades `high` nos 7 serviços + realinhamento do Prisma 7 + `overrides` de npm | 0 vulnerabilidades à época |
| 2026-09-11 | Monorepo unificado (10 repos) + CI/CD completo | Ver seção 2.4 |
| 2026-09-11 | Billing real (Stripe / Mercado Pago) atrás de `PAYMENTS_ENABLED` | Nunca testado com gateway real |
| 2026-09-23 | Remoção do `backend/` legado; gateway 404 para rota sem dono; `admin-service` apontando p/ `:3002` | Banco do monolito nunca teve dados reais |
| 2026-09-23 | Segmentação de redes em produção + gateway prod (`app.*`/`admin.*`, `trustProxy`/`GATEWAY_TRUSTED_PROXIES`) | `nginx -t` validado |
| 2026-09-24/26 | **E2E funcional** (Playwright, pacote `e2e/`) e correção dos bugs 1–15 das fases 0–4 (billing, core-finance, ai-service, patrimônio PRO) | Mergeado em `45e8581`; impacto em `docs/e2e-impacto.md` |
| 2026-09-26/27 | **Pentest**: 15 achados + revisão final (C1–C3, I1–I5) corrigidos e retestados ao vivo | PR #40 e #43; relatório em `docs/security/pentest-2026-09-26/` |
| 2026-09-27 | **I5**: segredo HMAC compartilhado → Ed25519 por serviço (forjar `iss` deixa de ser possível a quem não tem a chave privada do emissor) | Gerador em `scripts/generate-internal-keys.mjs` |
| 2026-09-27 | `npm run seed` funciona na imagem de produção real (`tsx` em dependência de produção + `src/` copiado) | Admin/auth/billing/wealth |
| 2026-10-03/04 | Mutation testing (Stryker) em `billing` e `wealth`; revertido no `core-finance` (parser de fatura é mau alvo) | Ver seção 4 (decisão pendente) |
| 2026-10-13 | CI quebrado após lote do Dependabot + boot do `ai-service` corrigidos (PR #53); TypeScript 7 no `admin-service` | Pipeline verde após o fix |
| 2026-10-13 | Provedores de IA Anthropic/OpenRouter | Seção 2.2 |
| 2026-11-14 | Fallback local de IA: Ollama → LM Studio (API compatível com OpenAI, Qwen3/Gemma 4) | Seção 2.2 |

### 3.1 Pendências antigas que **deixaram de ser pendências**

- "Criar `scripts/verify-all` / pipeline raiz único": **resolvido de fato pelo `ci.yml` + `ci-gate`** (build, unit+cobertura, integração Podman, lint, audit/Trivy/Gitleaks agendados). Um comando local único continua não existindo, mas o gap de orquestração acabou.
- "Rodar integração Podman por serviço em pipeline": feito (`integration` no `ci.yml`).
- "`HEALTHCHECK` do notification-service na porta errada": corrigido (`:3006`).
- "Fallback do gateway para o monolito mascarando rotas": removido junto com o `backend/`.
- "Aplicar `npm audit` em CI": coberto por Trivy diário + Dependabot.

---

## 4. Pendências abertas (priorizadas)

### P1 — LGPD: exportação e exclusão de conta não federadas

Aberto desde 2026-09-23, **confirmado inalterado no código** (`auth-service/src/modules/privacy/privacy.service.ts`: `pendingFederatedDomains: ['core-finance-service','wealth-service','ai-service']`; soft-delete com `purgeScheduledAt` +30 dias, sem job de purge em nenhum serviço).

- Exportação entrega só perfil, consentimentos e plano — **sem dados financeiros** (nem contas, metas, instituições).
- Exclusão faz só soft-delete no `auth_db`; `core_db`, `wealth_db`, `ai_db`, `billing_db` e notificações nunca são apagados.
- **Desenho já decidido** (Fase 5 do plano de correção): `GET /internal/users/:id/export` por serviço agregado pelo auth (falha inteira se um serviço falhar); purge por **fan-out HTTP orquestrado pelo auth** (`POST /internal/users/:id/purge`, tabela `account_purges`, `SKIP LOCKED`, flag `ACCOUNT_PURGE_MODE` default off) — *não* Redis Stream, porque os workers atuais fazem `xack` em erro. Billing retém `Invoice`/`CouponRedemption` (fiscal); decisão sobre `ConsentLog` pendente de revisão do DPO.
- Cada novo domínio (instituições, contas, metas) precisa entrar no export/purge.

### P1 — Itens que bloqueiam ligar `PAYMENTS_ENABLED`

Fonte: `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md`.

- **I3** — botão "Free" cancela na hora no gateway (sem aviso/proporcional); alinhar ao cancelamento no fim do período ou exigir confirmação.
- **I4** — evento de webhook que falhou (`FAILED`) nunca é reprocessado na reentrega do Stripe → usuário cobrado sem acesso.
- **I5** (do plano de pagamentos, *não confundir com o I5 do pentest, já fechado*) — checkout de um pago para outro deixa a assinatura antiga cobrando em dobro.
- Sem prova ao vivo com gateway real; bugs 1/3/4 do E2E seguem `@bug` aguardando Stripe configurado.
- Bug 13: `invoice.period_end` do Stripe é do item, não da assinatura (datas de período/faturas/e-mails erradas; acesso não afetado). M1: 404 do Mercado Pago tratado como "já cancelada".

### P2 — Observabilidade

- Os 7 `/health` retornam `status: 'ok'` fixo mesmo com Redis `unavailable` (confirmado em `auth-service/src/app.ts`; mesmo padrão nos demais).
- Sem `/health/live` e `/health/ready`; sem métricas uniformes; nenhum `AbortSignal` nas chamadas ao provedor de IA (M3).
- M4: loggers criados no carregamento do módulo ficam presos ao logger desligado (`wealth/core-finance/data-scope.ts`, `notification email provider`) → logs perdidos.
- Workers de stream não encerram de forma graciosa; `notification-service` tem falha de encerramento do libuv no Windows nos testes de integração (investigar).

### P2 — Contratos compartilhados sem governança

- `feature-keys.ts` existe em 4 serviços: `billing` e `core-finance` idênticos (hash igual), `ai` e `wealth` subconjuntos. Sem teste/CI que detecte divergência (M8).
- `notification-service.client.ts` triplicado em `auth`/`billing`/`core-finance`.
- `accounts_active` e `goals_active` só existem no `seed.ts` do billing, **não em migration** — banco criado só com `migrate deploy` fica sem elas.
- Recomendação: pasta `contracts/` versionada ou teste de CI que valide cada subconjunto contra o billing; OpenAPI por serviço e contract tests nos pares críticos.

### P2 — Migração Instituição → Contas (fase 4, *contract*)

Remover `Account.institutionName`, tabelas `institutions`/`institution_products` e o módulo de instituições do `wealth-service`, em PR/migration destrutiva **separada** (rollback do CD não reverte banco). Antes: confirmar que o script `scripts/migrate-wealth-institutions-to-core.mjs` rodou em todos os ambientes reais. Investimentos/Financiamentos ainda usam `institution` como texto.

### P2 — Frontend e qualidade

- **Cobertura do `finwise-hub`**: último valor medido (2026-09-11) foi 73,7% statements, abaixo do gate de 90%, após a troca do `@vitest/coverage-v8` para `^5`. O CI exige o gate, então **reverificar** se hoje passa (a suíte tem 69 arquivos de teste; o valor atual não foi medido nesta revisão).
- `finwise-hub` tem hoje 69 arquivos de teste, `admin-hub` apenas 6 — o `admin-hub` é o mais frágil em volume de teste.
- Verificação visual pendente do `FormDialog` (2 hubs) e do passo 9 da Tarefa 4.4 (usuário FREE → PRO no navegador).
- Tipo `Insight` do Dashboard usa `'general'` em vez de `'tip'`; rotas `/internal/insights` GET/POST sem chamador (remover).
- `POST /ai-insights/generate` responde 500 genérico quando a cota do Gemini estoura; o correto é 503.
- Upload com IA: cliente core→ai e nginx cortam em 15 s e a IA leva até 50 s (I2 do plano): timeout cai em "Outros" e retry duplica importação. Opções: fluxo assíncrono por stream, ou alinhar tempos (~55 s) + chave de deduplicação.

### P3 — Segurança: riscos residuais aceitos

- JWT interno sem `jti`/proteção contra replay (janela de 90 s).
- Bloqueio de `/internal/*` é por roteamento do gateway; a barreira de rede em produção depende da segmentação `edge`/`backend`/`egress`.
- Pentest — itens **não retestados ao vivo**: achado 6 (cache de IA por tenant), achado 11 (magic bytes do avatar).
- **Checklist manual do operador**: seed do admin em staging/prod sem a senha padrão; rotacionar a anon key do Supabase presente no histórico do git; `GEMINI_API_KEY`; `GATEWAY_TRUSTED_PROXIES` configurado no host; gerar as chaves Ed25519 com `scripts/generate-internal-keys.mjs`.
- `--force-recreate` sem `--build` mantém a imagem antiga (já causou falso alarme no reteste).

### P3 — Decisão pendente: mutation testing

Stryker mantido em `billing` e `wealth`, revertido no `core-finance`. Decidir se vira gate de CI (hoje não é) ou fica como ferramenta pontual.

### P3 — Higiene do repositório

Arquivos soltos na raiz sem commit: `analyze_with_claude.sh` (movido de `finwise-hub/`), `claude_analysis_prompt_*.txt`, `RELATORIO_CONSOLIDADO_ULTIMO_MES.md`. Decidir se versionar ou ignorar. Branches locais antigas (`feat/visao-familiar`, `fix/bugs-e2e-2026-09-23`, `chore/segmentacao-redes-prod`) provavelmente já mergeadas — podar.

---

## 5. Trabalho em andamento / não integrado

Branch `refactor/form-dialogs-padronizados`, **3 commits à frente de `origin/main`**, sem push/PR:

| Commit | Conteúdo | Falta |
|---|---|---|
| `0d5bc19` | Instituição como pai de contas e cartões (core-finance + gateway + finwise-hub) | PR, rodar migration/backfill nos ambientes, fase 4 |
| `325ae96` | Modo privacidade (ocultar valores financeiros) | PR |
| `97ccaf7` | `FormDialog` único nos 2 hubs (popup central no lugar de Sheets) | Verificação visual no navegador, PR |

Atenção ao revisar o PR: a migration `add_institutions` é aditiva (OK para rollback de imagem); `FormDialog` faz `stopPropagation` no submit porque o React propaga `submit` por portais (`InstitutionDialog` abre dentro do form de Contas).

---

## 6. Evidências de qualidade (últimas medições)

| Item | Último valor | Data | Observação |
|---|---|---|---|
| Vulnerabilidades `npm audit` (7 backends) | 0 | 2026-09-10 | Dependabot e Trivy diário seguem; reexecutar |
| Testes unitários, suítes ao vivo do pentest | admin 161, auth 242, billing 334, wealth 156 | 2026-09-27 | Demais serviços não recontados |
| Testes de integração | Verdes nos 7 (Podman) | 2026-09-10 / CI | notification: falha de encerramento libuv no Windows |
| `finwise-hub` | 376 testes; 73,7% statements | 2026-09-11 | **Abaixo do gate de 90%** — reverificar |
| `admin-hub` | 53 testes; 90,8% statements | 2026-09-10 | |
| Bundle inicial (gzip) | finwise-hub ~152 KB (teto 165); admin-hub ~140 KB (teto 155) | 2026-09-11 | |
| Arquivos de teste (contagem em 2026-10-13) | finwise-hub 69, admin-hub 6, auth 40, billing 37, core-finance 57, wealth 28, admin 31, ai 37, notification 35 | 2026-10-13 | Contagem de arquivos, não de casos |

---

## 7. Plano recomendado

**Próximo ciclo (conformidade e confiança)**
1. Fase 5: export LGPD federado + purge com fan-out HTTP (incluir instituições/contas/metas).
2. Fechar I3/I4/I5 de pagamentos e fazer a rodada ao vivo com Stripe antes de ligar `PAYMENTS_ENABLED`.
3. `/health/live` e `/health/ready` reais nos 7 backends (ready falha se Postgres/Redis críticos caírem) e correção do M4.
4. Abrir PR dos 3 commits locais, com verificação visual do `FormDialog`.

**Ciclo seguinte (higiene e escala)**
5. Teste/CI de divergência de `feature-keys` (M8) e migration para `accounts_active`/`goals_active`; considerar `contracts/`.
6. Fase 4 da migração Instituição→Contas (PR destrutivo separado).
7. Reverificar e, se preciso, recuperar a cobertura do `finwise-hub`; ampliar testes do `admin-hub`.
8. Upload com IA assíncrono (I2) e `AbortSignal` nas chamadas de IA (M3); 503 no esgotamento de cota.
9. Métricas uniformes, replay protection (`jti`) se o modelo de ameaça exigir, decisão sobre Stryker como gate.
10. Atualizar `AGENTS.md` raiz (provedores de IA) e podar branches/arquivos soltos.

---

## 8. Referências

- `docs/ci-cd.md` — configuração e operação do pipeline
- `docs/stack-runtime.md` — subir a stack e variáveis dos composes
- `docs/security/pentest-2026-09-26/` — pentest, achados e status da correção
- `docs/e2e-impacto.md` — impacto do E2E na aplicação
- `docs/superpowers/plans/2026-09-25-pendencias-fases-1-4.md` — pendências dos bugs do E2E
- `RELATORIO_NEGOCIO_PRODUTO.md` — diagnóstico de negócio e produto
- `RELATORIO_CONSOLIDADO_ULTIMO_MES.md` — esforço dos 234 commits dos últimos 40 dias
