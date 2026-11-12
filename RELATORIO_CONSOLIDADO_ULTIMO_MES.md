# Análise de esforço: 234 commits, últimos 40 dias

**Premissas:**
- As estimativas são de um dev sênior humano, sem assistência de IA. Vários commits têm co-autoria do Claude, então o tempo real foi menor.
- Os diffs vieram truncados, então estimei pelo tamanho, pelos arquivos tocados e pela mensagem do commit.
- **Implementação** é código, migration e config. **Testes** é escrever e rodar (unitário, integração com Podman/WireMock, E2E Playwright). **Review** é revisão e validação.
- Para caber na resposta, uso uma linha por commit. Merges e imports de subtree seguem agrupados, com o mesmo critério.
- Legenda de complexidade: T trivial, B baixa, M média, A alta, MA muito alta.

---

## 1. Hoje (13/10): FormDialog, instituição, IA multi-provider, CI (#1–#17)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 1 | 97ccaf7 | `FormDialog` único substitui Sheets/Dialogs em finwise-hub e admin-hub (27 arq.) | 6 | 3 | 1,5 | 10,5 | M |
| 2 | 325ae96 | Modo privacidade (`ValuesVisibilityProvider`, `useFormatCurrency`, 9 páginas) | 3 | 1,5 | 0,75 | 5,25 | B |
| 3 | 0d5bc19 | Instituição como pai de contas: migration com backfill, módulo `/institutions`, gateway, script de migração, UI (44 arq.) | 14 | 8 | 3 | 25 | A |
| 4, 7–13, 15–17 | merges | Merges de PRs e Dependabot (10 merges × 0,25 h) | 0 | 0 | 2,5 | 2,5 | T |
| 5 | 790d968 | Docs: runtime da stack, portas, diagnósticos de CI | 2,5 | 0 | 0,5 | 3 | T |
| 6 | 38b35e2 | Fix CI pós-Dependabot: lockfiles, flag `--experimental-vm-modules`, credencial vazia no ai-service | 3 | 1,5 | 1 | 5,5 | M |
| 14 | 316ace1 | ai-service: provedores Anthropic/OpenRouter, fallback no `AIAdapter` | 8 | 4 | 2 | 14 | M |

**Subtotal: 66 h**

## 2. Dependências e mutation testing (#18–#25)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 18 | 6006814 | Dependabot: 18 updates em 7 backends | 2 | 2 | 1 | 5 | B |
| 19 | 8a86f10 | Dependabot: 16 updates nos frontends | 1,5 | 1 | 0,5 | 3 | B |
| 20 | 9bdf0bf | Stryker no wealth; 3 testes que a mutação revelou (financing) | 3 | 2 | 0,75 | 5,75 | M |
| 21 | 71e0407 | Reverte Stryker no core-finance, depois do piloto inconclusivo | 1,5 | 0,75 | 0,25 | 2,5 | B |
| 22 | 05a9daf | Dependência Stryker (core/wealth) | 0,5 | 0 | 0,25 | 0,75 | T |
| 23 | 94bc1f4 | Stryker no billing; testes de borda de cupom | 3 | 2 | 0,75 | 5,75 | M |
| 24 | 7e40336 | **I5**: chaves Ed25519 por serviço no JWT interno (78 arq., 7 serviços, script de geração) | 12 | 6 | 3 | 21 | A |
| 25 | 392208b | Dependabot: TypeScript 7 | 1 | 0,5 | 0,25 | 1,75 | B |

**Subtotal: 45,5 h**

## 3. Pentest 26/09 e correções (#26–#38)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 26, 33 | merges | PR #43 e PR #42 | 0 | 0 | 0,5 | 0,5 | T |
| 27 | 822e27f | Docs: gap do `npm run seed` | 0,5 | 0 | 0,25 | 0,75 | T |
| 28 | cf81042 | `npm run seed` na imagem de produção (tsx em deps, `src/` nos Dockerfiles, 4 serviços) | 3 | 1,5 | 1 | 5,5 | M |
| 29 | 5825291 | Docs: achados 2–4 como "mitigados" e registro de I1/I2/I4 | 1,25 | 0 | 0,25 | 1,5 | T |
| 30 | 264ee3b | Seed do admin idempotente (I4) | 2 | 1 | 0,5 | 3,5 | B |
| 31 | 9b74a16 | CSP `connect-src` configurável via template e envsubst (I2) | 3 | 1,5 | 1 | 5,5 | M |
| 32 | 13db180 | CORS default deixa de ser `*` (I1) | 1 | 0,5 | 0,5 | 2 | B |
| 34 | aa005e4 | **PR #40: 15 achados** (231 arq.). Itens: IDOR de categoria, paginação, cache de IA por userId, allowlist de `iss`, política de senha, magic bytes de avatar, revogação de token em 4 serviços, lockout por conta, rate limit desacoplado do `NODE_ENV`, headers nginx, pin de digest, cleanup de `SERVICE_TOKEN`, guards de deploy e correções de CI | 70 | 38 | 14 | 122 | MA |
| 35 | f57e985 | Dependabot: CodeQL | 0,25 | 0 | 0,25 | 0,5 | T |
| 36 | d9d3fc4 | CI: permissões do `GITHUB_TOKEN`, baseline gitleaks, SARIF como artifact, cobertura do admin | 8 | 4 | 2 | 14 | A |
| 37 | ddcd42d | Dependabot: rate-limit v11 | 0,5 | 0,5 | 0,25 | 1,25 | B |
| 38 | 5ef3b6d | Relatório de pentest (3 frentes, 15 achados, 1346 linhas) | 16 | 0 | 1,5 | 17,5 | A |

**Subtotal: 174,5 h**

## 4. Correção dos bugs do E2E (#39–#101)

| # | Hash | Resumo | Impl | Test | Rev | Σ |
|---|---|---|---|---|---|---|
| 39 | e2e2686 | Testes `@bug` viram testes normais; rodada ao vivo | 3 | 1,5 | 0,75 | 5,25 |
| 40 | 45e8581 | Docs: impacto do E2E | 2 | 0 | 0,5 | 2,5 |
| 41 | 426581b | Docs: pendências das fases 1–4 | 1,5 | 0 | 0,25 | 1,75 |
| 42 | 10f34eb | Docs E2E: migration do wealth e gap do nginx | 0,75 | 0 | 0,25 | 1 |
| 43 | 4a1e0af | Copy do Dashboard inclui Família (M9) | 0,5 | 0,25 | 0,25 | 1 |
| 44 | 026fc6d | Union de status alinhada ao billing (M6) | 0,25 | 0,1 | 0,15 | 0,5 |
| 45 | b455f19 | Eventos de fatura atrasados ignorados (M2) | 2 | 1,5 | 0,75 | 4,25 |
| 46 | 117831e | Bloqueia trial para quem já é assinante (I1) | 2,5 | 2 | 1 | 5,5 |
| 47 | 0cb4dcb | Cards de patrimônio pedem upgrade no FREE | 2 | 1 | 0,5 | 3,5 |
| 48 | defe871 | Upgrade no painel de instituições | 1 | 0,75 | 0,25 | 2 |
| 49 | 4b3a4e1 | Upgrade em Investimentos/Financiamentos | 2 | 1,5 | 0,5 | 4 |
| 50 | 7eaf308 | Hooks de patrimônio sem retry em 402 | 1,5 | 1,5 | 0,5 | 3,5 |
| 51 | 7c12840 | Extrai `UpgradeRequiredCard` | 1,5 | 0,75 | 0,5 | 2,75 |
| 52 | 9e29095 | Helper `plan-gate` | 0,75 | 0,5 | 0,25 | 1,5 |
| 53 | 4b83222 | Gate `wealth_management` nas rotas do wealth | 2,5 | 2,5 | 1 | 6 |
| 54 | f97d4fc | WireMock do billing na integração do wealth | 2,5 | 1,5 | 0,75 | 4,75 |
| 55 | df8c8d2 | Middleware `checkFeature` (402/503) | 1,5 | 1,5 | 0,5 | 3,5 |
| 56 | 753f7d1 | Cliente billing: features e `hasFeatureAccess` | 1 | 1 | 0,5 | 2,5 |
| 57 | d21ade0 | Migration `wealth_management` | 2 | 2 | 0,75 | 4,75 |
| 58 | 50b32e4 | Feature key | 0,25 | 0,1 | 0,15 | 0,5 |
| 59 | 6caf17d | Timeout por provedor de IA | 2 | 1,5 | 0,75 | 4,25 |
| 60 | 7b13edf | Gateway: `/ai-insights` espera 60 s | 1 | 0,25 | 0,25 | 1,5 |
| 61 | 1bcd131 | E2E: consentimento antes dos insights | 0,25 | 0 | 0,25 | 0,5 |
| 62 | 93652f3 | Bug 15: rotas internas exigem userId | 2 | 2 | 0,75 | 4,75 |
| 63 | 9bb08e6 | `/internal/extract` exige userId e consentimento | 2 | 2 | 0,75 | 4,75 |
| 64 | ef9ac3b | core-finance envia userId na extração | 0,75 | 0,5 | 0,25 | 1,5 |
| 65 | 6e946ba | `/internal/financial-insights` valida userId | 2 | 1,5 | 0,75 | 4,25 |
| 66 | e44b553 | Insights públicos exigem consentimento | 2 | 2 | 0,75 | 4,75 |
| 67 | 96b1ad7 | Helper `enforceAiConsent` | 1 | 1 | 0,5 | 2,5 |
| 68 | 091376f | Resposta inválida da IA vira 502 | 1 | 1,5 | 0,5 | 3 |
| 69 | 041669e | Valida insights item a item, normaliza `type` | 3 | 2 | 1 | 6 |
| 70 | 38ff57b | Gate de plano dos insights via billing | 2,5 | 2,5 | 1 | 6 |
| 71 | ca1b4f6 | Worker de `billing.plan_updated` no ai-service | 2,5 | 1,5 | 0,75 | 4,75 |
| 72 | 79959b8 | `invalidateCache` | 0,5 | 0,5 | 0,25 | 1,25 |
| 73 | 5fb8fe5 | `FEATURE_KEYS` no ai-service | 0,5 | 0,25 | 0,25 | 1 |
| 74 | 532791d | Teste de integração de analytics | 0,75 | 0 | 0,25 | 1 |
| 75 | 92a9a33 | Upload exige consentimento de IA | 2 | 2 | 0,75 | 4,75 |
| 76 | 605d57b | Fallback de IA deriva o `type` do sinal | 1,5 | 1 | 0,5 | 3 |
| 77 | 45781d2 | Upload repassa o `type` do parser (bug 5) | 2 | 2 | 0,75 | 4,75 |
| 78 | 81554d4 | `jest.setup` com `IA_SERVICE_URL` | 0,5 | 0 | 0,25 | 0,75 |
| 79 | 3aa2c74 | Logger resolvido na hora da escrita | 1,5 | 1 | 0,5 | 3 |
| 80 | 23defc7 | Teste de integração C6.1 | 0,5 | 2 | 0,5 | 3 |
| 81 | a87ada5 | Falha ao resolver o usuário do webhook marca o evento FAILED (C6.3) | 1 | 1 | 0,5 | 2,5 |
| 82 | dc44284 | 404 do Stripe só conta com `resource_missing` (C6.2) | 1,5 | 1,5 | 0,5 | 3,5 |
| 83 | e0061fb | `subscription.canceled` antigo não rebaixa (C6.1) | 2 | 2 | 1 | 5 |
| 84 | 316ca19 | Bug 4: voltar para FREE cancela no gateway, 502 se falhar | 5 | 4 | 1,5 | 10,5 |
| 85 | 3c12729 | Webhook resolve o usuário por `providerSubscriptionId` | 3 | 3 | 1 | 7 |
| 86 | a110078 | Provider Stripe lê o formato basil | 3 | 2,5 | 1 | 6,5 |
| 87 | 2d1125b | Tipos de status em auth/core/ai | 1 | 0,75 | 0,5 | 2,25 |
| 88 | 6cad60c | Schemas aceitam PAST_DUE etc. | 1 | 1 | 0,5 | 2,5 |
| 89 | 4d28c50 | Membro não herda FAMILY de trial vencido | 2 | 2 | 0,75 | 4,75 |
| 90 | 58b02b4 | Membro ativo não ativa trial Família | 1 | 1,5 | 0,5 | 3 |
| 91 | 71cbc04 | Testes do service de features do admin | 0 | 2,5 | 0,5 | 3 |
| 92 | 0047492 | Trial aceita PRO ou FAMILY | 4 | 3 | 1,25 | 8,25 |
| 93 | 07ab014 | `ensureFamilyGroup` único | 1,5 | 1 | 0,5 | 3 |
| 94 | d5bf1b8 | Template de trial com nome do plano | 1 | 0,75 | 0,25 | 2 |
| 95 | d4bcd75 | Cupom do admin cria assinatura FREE | 1 | 1,5 | 0,5 | 3 |
| 96 | e69a7fa | Jest casa `\` e `/` (7 serviços) | 1,5 | 0,5 | 0,5 | 2,5 |
| 97 | 787c261 | Bug 2: `ensureSubscription` sob demanda | 4 | 3 | 1,25 | 8,25 |
| 98 | 86e4c37 | Plano detalhado, 45 tarefas (8383 linhas) | 8 | 0 | 2 | 10 |
| 99 | be3318f | Docs: DNS do Podman | 1 | 0 | 0,25 | 1,25 |
| 100 | ec27c5e | Docs: relatório de arquitetura | 0,5 | 0 | 0,1 | 0,6 |
| 101 | b0f3bc2 | Merge do pacote E2E | 0 | 0 | 0,5 | 0,5 |

**Subtotal: 221,85 h** (Impl 105,75 / Test 78,45 / Rev 37,65)

## 5. Pacote E2E Playwright (#102–#117)

| # | Hash | Resumo | Impl | Test | Rev | Σ |
|---|---|---|---|---|---|---|
| 102 | a6b499e | Rodada sem Stripe, trial Família | 2 | 0,5 | 0,5 | 3 |
| 103 | b83441c | Achados da revisão final do E2E (17 arq.) | 4 | 1,5 | 1,5 | 7 |
| 104 | 27338a8 | README | 1,5 | 0 | 0,5 | 2 |
| 105 | 138fd06 | Spec de patrimônio | 1,5 | 1 | 0,5 | 3 |
| 106 | 695b773 | Spec de importação com IA e insights | 3 | 1,5 | 0,75 | 5,25 |
| 107 | a4113b4 | Spec de Família | 2,5 | 1,5 | 0,75 | 4,75 |
| 108 | f1b284f | Spec de variações de billing, helper admin | 3,5 | 2 | 1 | 6,5 |
| 109 | eb9a0ae | Timeout no campo de e-mail do Checkout | 0,25 | 0,25 | 0,1 | 0,6 |
| 110 | 6c60fab | Spec de pagamento com Stripe real e helpers | 5 | 3 | 1,25 | 9,25 |
| 111 | 564651f | Spec de limites FREE | 2,5 | 1,5 | 0,75 | 4,75 |
| 112 | 2afdb86 | Spec de LGPD | 2 | 1,5 | 0,5 | 4 |
| 113 | 7eff6b2 | Base de sessão/fixtures e spec de conta | 4 | 2 | 1 | 7 |
| 114 | f3278e2 | Scaffold | 1,5 | 0,5 | 0,5 | 2,5 |
| 115 | 17d081b | gitignore | 0,15 | 0 | 0,1 | 0,25 |
| 116 | b1e602e | Plano do E2E (1802 linhas) | 6 | 0 | 1,5 | 7,5 |
| 117 | c748260 | Merge | 0 | 0 | 0,5 | 0,5 |

**Subtotal: 67,85 h**

## 6. Bugs do navegador e infraestrutura de produção (#118–#134)

| # | Hash | Resumo | Impl | Test | Rev | Σ |
|---|---|---|---|---|---|---|
| 118 | 51da675 | `useAnalyticsOverview` sem retry em 402 | 1,5 | 1 | 0,5 | 3 |
| 119 | 5ca16a5 | Análise mostra convite de upgrade | 2 | 1,5 | 0,75 | 4,25 |
| 120 | 3d0878f | Orçamento/fluxo de caixa sem gate indevido | 2,5 | 2 | 1 | 5,5 |
| 121 | 303cc3b | `formatDate` com fuso negativo | 1,5 | 1 | 0,5 | 3 |
| 122 | 81bf182 | Invalidação dos resumos | 1,5 | 2 | 0,5 | 4 |
| 123 | c5c8186 | `EXPORT_DIR` vazio na exportação LGPD | 1,5 | 1 | 0,5 | 3 |
| 124 | 867ccde | Corpo vazio com JSON em 5 serviços; conflito com o parser do webhook | 4 | 3 | 1,5 | 8,5 |
| 125, 131 | merges | Merges de branches | 0 | 0 | 1 | 1 |
| 126 | 814009b | Realip no gateway | 2,5 | 1,5 | 1 | 5 |
| 127 | 12f98d8 | `trustProxy` em 6 serviços | 3 | 2,5 | 1 | 6,5 |
| 128 | 7b60a61 | Gateway de produção: `nginx.prod`, `api-routes`, `/internal` fechado, smoke | 8 | 3 | 2,5 | 13,5 |
| 129 | 4bd13e1 | Barra final na URL base | 1,5 | 1 | 0,5 | 3 |
| 130 | b1ee826 | Redes edge/backend/egress | 3 | 1,5 | 1 | 5,5 |
| 132 | 1c3a65e | Docs: gap de LGPD | 2 | 0 | 0,5 | 2,5 |
| 133 | 5aa8941 | Remoção do monolito (285 arq.), análise de paridade, gateway e refs | 6 | 2 | 2 | 10 |
| 134 | 294ac78 | Import não usado, remoção de `root.conf` | 0,4 | 0 | 0,1 | 0,5 |

**Subtotal: 78,75 h**

## 7. Visão familiar, CI/CD e monorepo (#135–#158)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 135 | 30d907e | Merge da visão familiar | 0 | 0 | 0,5 | 0,5 | T |
| 136 | 3a0f06d | Docs de produto | 1,5 | 0 | 0,5 | 2 | T |
| 137 | 46106c9 | Frontend: aba Família, seletor de escopo, 36 arq. | 14 | 7 | 3 | 24 | A |
| 138 | 99c0f98 | wealth: escopo familiar, flag, cliente billing | 6 | 3 | 1,5 | 10,5 | M |
| 139 | 3eb19fe | core-finance: escopo `self/family/membro` (38 arq.) | 16 | 9 | 3,5 | 28,5 | A |
| 140 | d401cd7 | billing: grupo familiar, convites, endpoint interno, propagação | 14 | 8 | 3 | 25 | A |
| 141 | 4a782ab | Template `family-invite` | 1,5 | 0,75 | 0,5 | 2,75 | B |
| 142 | 8ce5b15 | auth: batch de usuários | 2,5 | 1,5 | 0,75 | 4,75 | B |
| 143 | d87aad1 | Runbook de CI/CD | 5 | 0 | 1,5 | 6,5 | M |
| 144 | 5471a24 | Pipeline CI/CD: matrix por mudança, build único, deploy SSH com rollback, scans, SBOM | 30 | 10 | 5 | 45 | MA |
| 145 | 7350798 | Prepara os projetos: ESLint raiz, `.env.integration`, defeitos achados (50 arq.) | 14 | 5 | 3 | 22 | A |
| 146 | e9b675e | gitignore | 0,15 | 0 | 0,1 | 0,25 | T |
| 147 | e380acb | Infra compartilhada da raiz | 1,5 | 0 | 0,5 | 2 | B |
| 148–158 | 11 commits | Incorporação de 10 repos via subtree, mais base do monorepo | 8 | 2 | 2 | 12 | M |

**Subtotal: 185,75 h**

## 8. Features de 10–11/09: pagamentos, onboarding, notificações (#159–#173)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 159 | 2fa6033 | `useBillingMetrics` no dashboard do admin | 4 | 2 | 1 | 7 | M |
| 160 | 91ebc3f | Onboarding guiado (front, 29 arq.) | 12 | 6 | 2,5 | 20,5 | A |
| 161 | 05bdd54 | Templates de pagamento | 1,5 | 1 | 0,5 | 3 | B |
| 162 | 54aa0fa | Módulo dashboard (admin) | 3,5 | 2,5 | 1 | 7 | M |
| 163 | 33d0e65 | **Gateway de pagamento** (Stripe/MP, webhooks, migrations, métricas, 40 arq.) | 40 | 22 | 8 | 70 | MA |
| 164 | c7b20f9 | Onboarding (backend) | 6 | 4 | 1,5 | 11,5 | M |
| 165 | 2307443 | `notify-user` fail-open | 1,5 | 1,5 | 0,5 | 3,5 | B |
| 166–167 | 7083944, 6ed7b59 | Fail-open nas preferências (2 serviços) | 2 | 2 | 1 | 5 | B |
| 168 | 6e950dd | Aba de notificações | 5 | 3 | 1,25 | 9,25 | M |
| 169 | fe1c343 | Canais por preferência (billing) | 4 | 3 | 1,25 | 8,25 | M |
| 170 | 9141680 | Teste de skip defensivo | 0,25 | 0,75 | 0,25 | 1,25 | T |
| 171 | a58ad4a | Canais por preferência (core) | 5 | 3,5 | 1,5 | 10 | M |
| 172 | 35977c3 | Providers Twilio SMS/WhatsApp, templates curtos | 12 | 7 | 2,5 | 21,5 | A |
| 173 | 5d3d519 | auth: preferências de notificação | 9 | 5 | 2 | 16 | A |

**Subtotal: 193,75 h**

## 9. Prisma, JWT interno e npm audit (#174–#194)

| # | Hash | Resumo | Impl | Test | Rev | Σ |
|---|---|---|---|---|---|---|
| 174 | 1ebf1a9 | Prisma downgrade acidental (wealth, 1º diagnóstico) | 1,25 | 0,5 | 0,25 | 2 |
| 175, 177, 179, 181, 183, 185 | 7eab9c7 e outros | Mesmo fix em notification, admin, ai, core, billing e auth (6 × 1,5) | 6 | 1,5 | 1,5 | 9 |
| 176 | 5d6be56 | Teste do notification com JWT interno | 0,25 | 0,25 | 0,1 | 0,6 |
| 178 | cea2938 | JWT interno no admin | 3 | 1,5 | 1 | 5,5 |
| 180 | b0b41ba | JWT interno no ai (20 arq.) | 3,5 | 2 | 1 | 6,5 |
| 182 | 26e9177 | `jest.setup` do core | 0,1 | 0 | 0,1 | 0,2 |
| 184 | 1bca3d3 | Docs do billing | 0,4 | 0 | 0,1 | 0,5 |
| 186 | 1b7e176 | JWT interno no auth | 4 | 2,5 | 1,25 | 7,75 |
| 187 | 00c6ff2 | Vulnerabilidades npm no finwise-hub (react-router 7, vitest 5) | 5 | 3 | 1 | 9 |
| 188 | 701aaae | Vulnerabilidades + remoção do middleware órfão (wealth) | 2,5 | 1,5 | 0,75 | 4,75 |
| 189 | 0f67acd | Vulnerabilidades + JWT interno (notification) | 4,5 | 3 | 1,25 | 8,75 |
| 190 | a22153f | Vulnerabilidades + JWT + `requireInternalIssuer` (core, 26 arq.) | 6 | 4 | 1,75 | 11,75 |
| 191 | ea89f07 | Idem (billing, 27 arq.) | 6 | 4 | 1,75 | 11,75 |
| 192, 193, 194 | d0b93c8, a1b5d60, eb48e8e | npm audit em admin, ai e auth (3 × 2,75) | 4,5 | 2,25 | 1,5 | 8,25 |

**Subtotal: 86,3 h**

## 10. Metas, notificações transacionais, contas (#195–#220)

| # | Hash | Resumo | Impl | Test | Rev | Σ | Cx |
|---|---|---|---|---|---|---|---|
| 195 | 6550a6f | Template de meta atingida | 1 | 0,75 | 0,25 | 2 | B |
| 196 | 917e7d4 | UI de metas | 8 | 5 | 2 | 15 | M |
| 197 | 904a720 | Módulo de metas (14 arq., 2120 linhas) | 14 | 9 | 3 | 26 | A |
| 198 | 49c70df | Feature `goals_active` | 1 | 0,5 | 0,5 | 2 | B |
| 199 | 6cd89a0 | Troca para pnpm | 1 | 0,5 | 0,25 | 1,75 | B |
| 200 | 3f4bccb | docker-compose do admin-hub, Dockerfile | 1 | 0,25 | 0,25 | 1,5 | B |
| 201 | 86e1c4c | Lockfile | 0,5 | 0,5 | 0,25 | 1,25 | T |
| 202 | 6a14b80 | Notificações transacionais por e-mail, 17 arq. | 7 | 4,5 | 2 | 13,5 | M |
| 203 | 885ede3 | Notification no billing | 5 | 3,5 | 1,5 | 10 | M |
| 204 | 1ccc004 | Notification e ai no core, alertas de orçamento | 7 | 5 | 2 | 14 | M |
| 205 | 0fa0de3 | Cookie HttpOnly e notification no auth | 6 | 4 | 1,75 | 11,75 | M |
| 206 | 128ea3e | Integração de contas (core) | 1 | 5 | 1 | 7 | M |
| 207 | 3c2b472 | Feature `accounts_active` | 1,5 | 1 | 0,5 | 3 | B |
| 208 | d2cc2e1 | Módulo de contas e remoção do campo legado | 10 | 6 | 2,5 | 18,5 | A |
| 209 | 9f45752 | Frontend de contas, 16 arq. | 9 | 6 | 2,5 | 17,5 | A |
| 210, 213, 215, 217, 219 | merges | 5 merges | 0 | 0 | 1,25 | 1,25 | T |
| 211 | d49c954 | `jest.setup` do auth | 0,5 | 0,25 | 0,25 | 1 | T |
| 212 | 147cc6b | Mock de ioredis (auth) | 1 | 0,5 | 0,25 | 1,75 | B |
| 214 | 133a4e8 | Ordem das migrations de categorias | 1,5 | 1,5 | 0,75 | 3,75 | M |
| 216 | 88336a7 | Mock de ioredis (core) | 1 | 0,5 | 0,25 | 1,75 | B |
| 218 | f051e97 | Teste de features do plano | 1 | 0,5 | 0,25 | 1,75 | B |
| 220 | 7b8b4a7 | `.env.example` | 0,25 | 0 | 0,25 | 0,5 | T |

**Subtotal: 156,5 h**

## 11. Consolidação final de testes de integração (#221–#234)

| # | Hash | Resumo | Impl | Test | Rev | Σ |
|---|---|---|---|---|---|---|
| 221–226 | merges | 6 merges | 0 | 0 | 1,5 | 1,5 |
| 227 | 13ca32e | Remove `isolatedModules` (ai) | 1 | 1 | 0,25 | 2,25 |
| 228 | 3d019d7 | Remove `isolatedModules` (core) | 1 | 1 | 0,25 | 2,25 |
| 229 | b8c0c9d | Remove `isolatedModules` (billing) | 1,5 | 1 | 0,5 | 3 |
| 230 | 68dcf03 | Jornada de Redis Streams | 3 | 2,5 | 1 | 6,5 |
| 231 | 9a5c1db | Parada simétrica de workers e mocks | 2 | 1,5 | 0,75 | 4,25 |
| 232 | 6f3b35c | Jornada de upload de avatar | 1,5 | 1,5 | 0,5 | 3,5 |
| 233 | 4c81906 | Jornada do catálogo de features | 1 | 1,5 | 0,5 | 3 |
| 234 | 739bbc7 | Testes de auth do admin com cookie | 1,5 | 1 | 0,5 | 3 |

**Subtotal: 29,25 h**

---

# 📊 Relatório consolidado

**Resumo executivo**
- Commits: 234, sendo 29 merges, 11 de monorepo e 5 do Dependabot.
- Arquivos alterados: 1190, segundo os dados fornecidos.
- Linhas adicionadas e removidas: não consegui somar com confiabilidade, porque os diffs vieram truncados. O volume é inflado por lockfiles (milhares de linhas) e por 26 mil linhas de `.superpowers/` e do `backend/` removidos.

**Distribuição (aproximada)**
- Features: ~45
- Bug fixes: ~85
- Refatoração: 1
- Documentação: ~17
- Chore/CI/deps/testes: ~46
- Merges: 29
- Monorepo: 11

**Áreas do stack mais afetadas**
1. billing-service: ~45 commits (pagamentos Stripe, trial, família, gates).
2. core-finance-service: ~35 commits (contas, instituições, escopo familiar, IDOR).
3. ai-service: ~25 commits (consentimento, timeout, validação, providers).
4. finwise-hub: ~30 commits (FormDialog, upgrade cards, família, privacidade).
5. Infra/CI/segurança: ~30 commits (pipeline, gateway, redes, pentest, JWT Ed25519).

## ⏱️ Tempo consolidado

| Categoria | Horas |
|---|---|
| Implementação | **710,2** |
| Testes | **398,7** |
| Review | **197,1** |
| **TOTAL GERAL** | **≈ 1.306 h** |

**Detalhe de testes (estimado):** unitário ~160 h, integração ~140 h, E2E Playwright ~70 h, manual/mutation/visual ~29 h.

**Totais por bloco**

| Bloco | Horas |
|---|---|
| Hoje, 13/10 (#1–17) | 66 |
| Dependências e mutation testing (#18–25) | 45,5 |
| Pentest e correções (#26–38) | 174,5 |
| Bugs do E2E (#39–101) | 221,85 |
| Pacote E2E (#102–117) | 67,85 |
| Bugs do navegador e infra de produção (#118–134) | 78,75 |
| Visão familiar, CI/CD e monorepo (#135–158) | 185,75 |
| Pagamentos, onboarding e notificações (#159–173) | 193,75 |
| Prisma, JWT e npm audit (#174–194) | 86,3 |
| Metas, e-mails e contas (#195–220) | 156,5 |
| Testes de integração finais (#221–234) | 29,25 |

**Timeline**
- Foco total de um dev: 1.306 h ≈ 163 dias úteis (~33 semanas).
- Com reuniões e ciclos de code review: ~40 semanas calendário para um dev. Para uma equipe de 3 devs, ~3 meses.
- O ritmo real (40 dias) só foi possível com forte assistência de IA, que a maioria dos commits registra.

**Complexidade**
- Triviais: ~55 (inclui os 29 merges)
- Baixa: ~70
- Média: ~65
- Alta: ~35
- Muito alta: ~9 (#34 pentest, #144 pipeline CI/CD, #163 pagamentos, #139/#140/#3 por volume)

## Riscos identificados
- **Pagamentos sem prova ao vivo (Alto):** os bugs 1, 3 e 4 só têm testes com fixtures. O formato real do Stripe pode divergir. `PAYMENTS_ENABLED` segue desligado, mas os pendentes I3, I4 e I5 (cancelamento imediato, reprocessamento de webhook, troca de plano pago) ainda são cobrança indevida em potencial.
- **Migration da instituição, contract pendente (Médio):** a fase 4 (contract) não foi feita. Wealth e core mantêm dados duplicados até o script rodar. A ordem de deploy billing → wealth só é garantida no CD.
- **Cobertura do finwise-hub (Médio):** o piso é 74/76 %, abaixo da meta de 90 %. Os 27 arquivos do `FormDialog` não passaram por verificação visual.
- **Instabilidade de ambiente (Médio):** o DNS do Podman oscila e o rate limit de Gemini estoura em rodadas seguidas do E2E.
- **Dependências em major (Baixo):** TypeScript 7, react-router 7, vitest 5, fastify-plugin 6. O CI já quebrou uma vez por lockfile dessincronizado (#6).

## Recomendações
- Fazer a prova ao vivo com Stripe sandbox e corrigir I3, I4 e I5 antes de ligar `PAYMENTS_ENABLED`.
- Fazer a verificação visual do `FormDialog` e do modo privacidade, que estão sem commit de review.
- Rodar o contract da instituição (remover `institution_name` e as rotas antigas do wealth) depois de executar o script de migração com `--dry-run`.
- Colocar o Dependabot em grupos menores e exigir `npm ci` no CI, para evitar repetir o quebra-CI do #6.
- Retomar a Fase 5 (LGPD): exportação federada e purge de contas.

## Observações
- Os 11 commits de subtree e os 29 merges somam só ~15 h. O peso real está em #34, #144, #163, #139, #140 e #3.
- Os commits #166/#167 e #174–#185 repetem a mesma correção em vários serviços. No cálculo, o primeiro custa mais (diagnóstico) e os demais menos.
- A estimativa é de esforço de **engenharia**. Não inclui as discussões de produto e arquitetura que geraram os planos de 8 mil linhas (#98, #116).