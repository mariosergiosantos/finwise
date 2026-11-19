# Unificar o wealth-service no core-finance-service — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mover investimentos e financiamentos do `wealth-service` para módulos do `core-finance-service`, com chaves estrangeiras reais para instituições e contas, e aposentar o `wealth-service` e o `wealth_db`.

**Architecture:** Strangler em 3 fases. Fase 1 (expand) cria tabelas e módulos no core sem mudar o comportamento de produção; as chamadas HTTP para o wealth passam por uma interface `PositionsGateway`, com implementação remota (hoje) e local, escolhida pela env `WEALTH_POSITIONS_MODE`. Fase 2 (cutover) copia os dados, vira o gateway e a flag. Fase 3 (contract) remove o wealth-service e tudo que o cerca.

**Tech Stack:** Fastify 5, Prisma (`core_db`), Zod, Jest, PostgreSQL, nginx, scripts Node (`tsx` + `pg`).

**Spec:** a seção "Contexto e decisão" deste arquivo.

## Global Constraints

- Migrations são aditivas (expand/contract): o rollback do CD reverte a imagem, nunca o banco. Nenhuma migration desta iniciativa remove coluna ou tabela de `core_db`.
- Os contratos públicos `GET|POST|PUT|DELETE /investments` e `/financings` (payload, status, mensagens) não mudam. O frontend (`finwise-hub`) não é tocado.
- A feature de plano continua `wealth_management` (`FEATURE_KEYS.WEALTH_MANAGEMENT`, `ai_chat` etc. inalteradas). Sem ela a rota responde 402; com o billing fora do ar não pode liberar o acesso (fail-closed).
- Todo dado é escopado por `userId`; a visão familiar usa `resolveDataScope` + `ownedScopeWhere` de `core-finance-service/src/lib/data-scope.ts`.
- As rotas de dados mantêm o rate limit `DATA_ROUTE_RATE_LIMIT` (60 req/min, achado 14b do pentest 2026-09-26).
- Rotas `/internal/*` seguem fora do gateway; emissores permitidos continuam sendo os de hoje (`ai-service` para ai-tools, `auth-service` para LGPD).
- Dado pessoal novo entra no export/purge de LGPD do mesmo serviço.
- Cobertura mínima de 90% no core (`npm run test:coverage`).
- Actions do GitHub continuam pinadas por SHA: este plano só remove linhas de workflow, nunca adiciona action.
- Migrations do core têm timestamp maior que `20261117120000` (a última hoje).
- Mensagens de commit seguem o padrão `tipo(escopo): descrição` em português e terminam com a linha `Co-Authored-By` de quem executa.
- Parte de uma branch nova a partir da `main`, depois que a branch `feat/analise-plano-personalizavel` (income-plan) for mergeada. Hoje a árvore tem mudanças não commitadas em `core-finance-service/prisma/schema.prisma`.

## Review Focus

Falhas que a especificação sugere e que mais provavelmente atingem quem usa o sistema, da mais provável para a menos:

1. Posição legada com `institution_id` ou `account_id` apontando para um id que não existe no core (as instituições do wealth foram recriadas com ids novos na fase 2 do "instituição pai"). A cópia grava `NULL`, mantém o texto `institution` e não derruba o script. (Task 7)
2. Reexecutar a cópia, ou rodá-la quando o core já tem uma posição com o mesmo `external_id` e outro `id`. Não pode duplicar nem quebrar a unicidade. (Task 7)
3. Informar `accountId` ou `institutionId` de outro usuário ao criar investimento. Sem FK a API aceitava qualquer id; com FK real o banco aceitaria, e isso vazaria entre usuários. A API precisa recusar. (Task 3)
4. Renomear uma instituição e o texto `institution` das posições ficar velho, porque antes a propagação era HTTP "melhor esforço". Agora é na mesma transação. (Task 6)
5. Billing indisponível na hora do gate: o wealth respondia 503 (fail-closed); o `checkFeature` do core não captura o erro. O comportamento tem que ficar igual ao do wealth. (Task 3)

---

## Contexto e decisão (ADR-001)

**Status:** Proposto. **Data:** 2026-11-17. **Decisor:** Mário.

**Contexto.** O wealth-service tem ~3,3 mil linhas e 4 modelos contra ~14,4 mil e 16 do core, e depende dele em quase tudo:

- `Institution` duplicada, sincronizada por `PATCH /internal/institutions/:id` com falha silenciosa (as cópias de nome podem divergir).
- `Investment.account_id` e `institution_id` sem FK (outro banco).
- Exclusão de conta `investment` consulta `GET /internal/investments/count` por HTTP.
- O sync do Open Finance escreve posições por HTTP (`syncPositions`, `deletePositions`, `detachPositions`).
- `data-scope.ts`, cliente do billing, `internal-jwt`, `feature-keys`, `ai-tools` e export/purge de LGPD existem nos dois serviços.
- O módulo público `/institutions` do wealth é código morto (o gateway manda `/institutions` para o core).
- Não há ganho de escala ou isolamento: mesmo usuário, mesmo plano, sem carga própria.

**Decisão.** Unificar: investimentos e financiamentos viram módulos do core; as tabelas vão para o `core_db` com FKs reais; o wealth-service é aposentado.

**Alternativa descartada.** Manter separado e só consertar as dores (bibliotecas compartilhadas, sincronização de instituições). Mantém a mesma complexidade e a divergência de dados.

**Consequências.**

- Mais fácil: integridade referencial, uma transação para renomear instituição e excluir dados, uma única cópia de `data-scope`/ai-tools/LGPD, menos um container, banco, rota e chave Ed25519.
- Mais difícil: o core cresce; a migração de dados exige janela curta com `/investments` e `/financings` em 503.
- Decisão a confirmar: o `wealth_db` fica no ar por até 14 dias após o cutover (para rollback) e depois é descartado. Como o prazo de apagamento da LGPD é 30 dias, o resíduo de quem pedir exclusão nesse intervalo some junto com o banco. O `wealth-service` sai da lista de domínios do auth-service já no cutover.
- A coluna de texto `institution` nas posições continua (o contrato devolve e filtra por ela); passa a ser atualizada na mesma transação do rename. Derivá-la por join fica para depois.

---

# FASE 1 — Expand (nenhuma mudança de comportamento em produção)

### Task 1: Tabelas e FKs no core_db

**Files:**
- Modify: `core-finance-service/prisma/schema.prisma`
- Create: `core-finance-service/prisma/migrations/20261118120000_add_investments_financings/migration.sql`

**Interfaces:**
- Produces: modelos Prisma `Investment` e `Financing`; enums `InvestmentType`, `InvestmentStatus`, `RateType`, `FinancingType`, `FinancingStatus` (mesmos valores e mesmos `@@map` do wealth); `Institution.investments`, `Institution.financings` e `Account.investments` (relações inversas). O enum `DataSource` do core já existe (`manual`, `open_finance`, `statement`) e é reutilizado.

- [ ] **Step 1: Copiar os 5 enums e os 2 modelos de `wealth-service/prisma/schema.prisma`** (linhas 10-54 e 94-168) para o schema do core, com estas diferenças:
  - `institutionId` ganha `institution Institution? @relation(fields: [institutionId], references: [id], onDelete: SetNull)`.
  - `Investment.accountId` ganha `account Account? @relation(fields: [accountId], references: [id], onDelete: SetNull)`.
  - `connectionId` continua uma coluna `@db.Uuid` sem FK (o ciclo de vida já é explícito em `open-finance.service.ts`).
  - Remover os comentários "sem FK: outro banco". Manter `institution String?` e todos os índices e `@@map`.

- [ ] **Step 2: Gerar a migration**

Run (em `core-finance-service/`): `npx prisma migrate dev --name add_investments_financings`
Expected: pasta nova com timestamp maior que `20261117120000`; renomeie a pasta para `20261118120000_add_investments_financings` se o timestamp gerado for outro.

- [ ] **Step 3: Conferir que o SQL é só aditivo**

Run: `grep -inE "DROP|ALTER COLUMN|RENAME" prisma/migrations/20261118120000_add_investments_financings/migration.sql`
Expected: nenhuma linha. O arquivo só tem `CREATE TYPE`, `CREATE TABLE`, `CREATE UNIQUE INDEX`, `CREATE INDEX` e `ADD CONSTRAINT ... FOREIGN KEY ... ON DELETE SET NULL`.

- [ ] **Step 4: Regenerar o client e compilar**

Run: `npx prisma generate && npx tsc --noEmit`
Expected: sem erros.

- [ ] **Step 5: Commit**

```bash
git add core-finance-service/prisma
git commit -m "feat(core): tabelas de investimentos e financiamentos com FK para instituição e conta"
```

### Task 2: PositionsGateway (remoto hoje, local pronto)

**Files:**
- Create: `core-finance-service/src/modules/open-finance/positions-gateway.ts`
- Create: `core-finance-service/src/modules/open-finance/open-finance.position-mappers.ts` (+ `.test.ts`)
- Create: `core-finance-service/src/modules/open-finance/open-finance.positions.service.ts` (+ `.test.ts`)
- Modify: `core-finance-service/src/lib/wealth-service.client.ts` (importa os mappers; `implements PositionsGateway`)
- Modify: `core-finance-service/src/config/env.ts` (nova env)
- Modify: `core-finance-service/src/modules/open-finance/{open-finance.container,open-finance.service,open-finance.sync.service}.ts`, `src/modules/accounts/account.service.ts` (+ seus testes)

**Interfaces:**
- Produces, em `positions-gateway.ts`:
  ```ts
  export interface PositionsGateway {
    syncPositions(userId: string, connectionId: string, institution: string, investments: PluggyInvestment[], loans: PluggyLoan[], institutionId?: string, accountId?: string): Promise<void>;
    deletePositions(userId: string, connectionId: string): Promise<void>;
    detachPositions(userId: string, connectionId: string): Promise<void>;
    countPositionsByAccount(userId: string, accountId: string): Promise<number>;
  }
  export function getPositionsGateway(): PositionsGateway | null; // null só em modo remote sem WEALTH_SERVICE_URL (dev sem wealth)
  ```
- Produces: `class LocalPositionsGateway implements PositionsGateway` e `export const localPositionsGateway` em `open-finance.positions.service.ts`; `mapInvestment(investment: PluggyInvestment)` e `mapFinancing(loan: PluggyLoan)` (mesmas assinaturas e retornos de hoje, movidas para `open-finance.position-mappers.ts`).
- Env: `WEALTH_POSITIONS_MODE: z.enum(['remote','local']).default('remote')`.
- Consumes: `WealthServiceClient` (sem mudança de comportamento).

- [ ] **Step 1: Mover `mapInvestment`, `mapFinancing` e suas constantes/auxiliares** (`INVESTMENT_TYPES`, `INDEXED_RATE_TYPES`, `resolveRate`, `financingType`, `monthlyPayment`, `dateOnly`) de `wealth-service.client.ts` para `open-finance.position-mappers.ts`, e mover para `open-finance.position-mappers.test.ts` os testes de mapeamento que hoje estão em `wealth-service.client.test.ts`. O client passa a importar de lá.

- [ ] **Step 2: Escrever os testes falhos de `LocalPositionsGateway`** (mesmo padrão de mock do Prisma de `account.service.investment.test.ts`):
  - `sync grava posição nova com source open_finance, connectionId e sharedWithFamily false`
  - `sync repetido com o mesmo externalId faz upsert e não duplica`
  - `sync grava accountId só em investimentos, nunca em financiamentos`
  - `sync sem startDate deixa o padrão do banco (não envia startDate)`
  - `detachPositions converte em manual: source manual, connectionId null, externalId null`
  - `deletePositions remove só source open_finance da conexão`
  - `countPositionsByAccount conta posições de qualquer status da conta do usuário`

Run: `npx jest src/modules/open-finance/open-finance.positions.service.test.ts`
Expected: FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `LocalPositionsGateway`.** Porta `OpenFinancePositionsService` do wealth (`wealth-service/src/modules/open-finance/open-finance.service.ts`): `syncPositions` aplica `mapInvestment`/`mapFinancing` e depois o mesmo upsert por `externalId`; `deletePositions`/`detachPositions` idênticos; `countPositionsByAccount` usa `prisma.investment.count({ where: { userId, accountId } })`.

- [ ] **Step 4: Rodar os testes do Step 2**

Run: `npx jest src/modules/open-finance`
Expected: PASS.

- [ ] **Step 5: Adicionar `WEALTH_POSITIONS_MODE` ao `env.ts` e implementar `getPositionsGateway()`** (`local` → `localPositionsGateway`; `remote` → `new WealthServiceClient(env.WEALTH_SERVICE_URL)` ou `null` sem a URL). Teste: `env.test` valida o default `remote` e rejeita um valor inválido.

- [ ] **Step 6: Trocar os consumidores.** Em `open-finance.container.ts`, `open-finance.service.ts` e `open-finance.sync.service.ts`, a dependência `wealth` passa a se chamar `positions` e recebe `getPositionsGateway()`; em `account.service.ts` o segundo parâmetro do construtor (`positions`) usa `getPositionsGateway()` como padrão. `InstitutionService` não muda nesta task. Atualizar os testes que montam essas dependências.

Run: `npx jest src/modules/open-finance src/modules/accounts && npx tsc --noEmit`
Expected: PASS. Com `WEALTH_POSITIONS_MODE` ausente o comportamento é o de hoje (remoto).

- [ ] **Step 7: Commit**

```bash
git add core-finance-service/src
git commit -m "refactor(open-finance): PositionsGateway com implementação local atrás de WEALTH_POSITIONS_MODE"
```

### Task 3: Módulo `investments` no core

**Files:**
- Create: `core-finance-service/src/modules/investments/investment.{routes,controller,schema,service}.ts` e os `.test.ts` correspondentes
- Create: `core-finance-service/src/lib/rate-limit-policies.ts` (cópia de `wealth-service/src/lib/rate-limit-policies.ts`)
- Modify: `core-finance-service/src/app.ts` (`app.register(investmentRoutes, { prefix: '/investments' })`, tag `Investments` no swagger)
- Modify: `core-finance-service/src/middlewares/check-feature.ts` (+ teste), se o Step 2 mostrar que o gate não é fail-closed
- Test: `core-finance-service/src/test/integration/investments.test.ts`, `src/test/integration/family-scope.test.ts` (acrescentar investimentos)

**Interfaces:**
- Produces: `investmentRoutes(app: FastifyInstance)`; `InvestmentService` com os mesmos métodos do wealth.
- Consumes: `checkFeature(FEATURE_KEYS.WEALTH_MANAGEMENT)`, `resolveDataScope`, `scopeQuerySchema`, `asScope`, `ownedScopeWhere`, `DATA_ROUTE_RATE_LIMIT`, `idParamSchema` (`src/lib/schemas.ts`).

- [ ] **Step 1: Copiar `wealth-service/src/modules/investments/*` (sem `investment-internal.routes.*`, que morre com o `countByAccount` remoto)** e ajustar os imports para os libs do core (`data-scope`, `schemas`, `prisma`, `rate-limit-policies`, `check-feature`, `verify-jwt`). Mesmos endpoints e schemas Zod: o contrato público não muda.

- [ ] **Step 2: Escrever o teste do gate, antes de ligar a rota** em `investment.routes.test.ts`:
  - `retorna 402 sem a feature wealth_management`
  - `não libera e não responde 402 quando o billing falha (503)` — mock de `hasFeatureAccess` que lança.

Run: `npx jest src/modules/investments/investment.routes.test.ts`
Expected: o segundo teste FALHA se o core propagar o erro como 500. Nesse caso, fazer `checkFeature` capturar a falha e lançar um erro com `statusCode = 503` e a mensagem do wealth (`wealth-service/src/middlewares/check-feature.ts`). O teste de `check-feature.test.ts` do core ganha o mesmo caso.

- [ ] **Step 3: Escrever os testes de ownership que o wealth não podia ter** (integração, `investments.test.ts`):
  - `POST /investments com accountId de outro usuário é recusado` (mesma resposta que o core já dá para conta de outro usuário em transações; reutilizar `src/lib/account-ownership.ts`)
  - `POST /investments com institutionId de outro usuário é recusado` (checagem equivalente, no módulo `institutions`)
  - `PUT /investments/:id` com os mesmos ids de outro usuário também é recusado

Expected: FAIL até a validação existir no `InvestmentService` (create e update). A conta não precisa ser do tipo `investment` (dado legado).

- [ ] **Step 4: Portar os testes do wealth** (`investment.service.test.ts`, `investment.controller.test.ts`, `family-scope.test.ts` parte de investimentos, `wealth-feature-gate.test.ts`, `integration/investments.test.ts`) para o core e fazê-los passar.

Run: `npx jest src/modules/investments` e `npm run test:integration`
Expected: PASS (integração via Podman, como nos demais módulos).

- [ ] **Step 5: Commit**

```bash
git add core-finance-service/src
git commit -m "feat(investments): módulo de investimentos no core-finance (ainda sem rota no gateway)"
```

### Task 4: Módulo `financings` no core

**Files:**
- Create: `core-finance-service/src/modules/financings/financing.{routes,controller,schema,service}.ts` e `.test.ts`
- Modify: `core-finance-service/src/app.ts` (`prefix: '/financings'`)
- Test: `core-finance-service/src/test/integration/financings.test.ts`

**Interfaces:**
- Produces: `financingRoutes(app: FastifyInstance)`; `FinancingService`.
- Consumes: os mesmos libs da Task 3.

- [ ] **Step 1: Copiar `wealth-service/src/modules/financings/*` e ajustar os imports**, como na Task 3. Mesmos endpoints, schemas e gate `wealth_management`.
- [ ] **Step 2: Testes de ownership**, análogos ao Step 3 da Task 3: `POST /financings com institutionId de outro usuário é recusado`; o mesmo para `PUT`.
- [ ] **Step 3: Portar `financing.service.test.ts`, `financing.controller.test.ts`, a parte de financiamentos de `family-scope.test.ts` e `integration/financings.test.ts`.**

Run: `npx jest src/modules/financings` e `npm run test:integration`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add core-finance-service/src
git commit -m "feat(financings): módulo de financiamentos no core-finance (ainda sem rota no gateway)"
```

### Task 5: ai-tools de patrimônio no core

**Files:**
- Modify: `core-finance-service/src/modules/ai-tools/ai-tools.routes.ts` (+ `.test.ts`), `ai-tools.schema.ts`
- Create: `core-finance-service/src/modules/ai-tools/ai-tools.portfolio.service.ts` (+ `.test.ts`)

**Interfaces:**
- Produces: `POST /internal/ai-tools/investments` e `POST /internal/ai-tools/financings` (corpo: `investmentsBodySchema` e `financingsBodySchema`, copiados de `wealth-service/src/modules/ai-tools/ai-tools.schema.ts`); `portfolioAiToolsService.investments(scope: DataScope, body)` e `.financings(scope, body)`, com as mesmas respostas do wealth. Emissor permitido: só `ai-service` (mesmo `preHandler` das outras rotas do arquivo).

- [ ] **Step 1: Portar `ai-tools.service.test.ts` e `ai-tools.routes.test.ts` do wealth** para os arquivos acima. Casos obrigatórios: `rejeita emissor que não seja ai-service (403)`, `scope de membro fora do grupo familiar é 403`, `scope family inclui só itens compartilhados dos outros membros`.

Run: `npx jest src/modules/ai-tools`
Expected: FAIL (rotas e service inexistentes).

- [ ] **Step 2: Copiar o service do wealth** (`ai-tools.service.ts`) para `ai-tools.portfolio.service.ts`, usando `ownedScopeWhere`/`resolveDataScope` do core; registrar as duas rotas no `aiToolsRoutes` existente.

- [ ] **Step 3: Rodar**

Run: `npx jest src/modules/ai-tools`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add core-finance-service/src/modules/ai-tools
git commit -m "feat(ai-tools): ferramentas de investimentos e financiamentos no core-finance"
```

### Task 6: LGPD e rename de instituição na mesma transação

**Files:**
- Modify: `core-finance-service/src/modules/internal/internal-user-data.service.ts` (+ teste de unidade e `src/test/integration/internal-user-data.test.ts`)
- Modify: `core-finance-service/src/modules/institutions/institution.service.ts` (+ `institution.service.test.ts`, `src/test/integration/institutions.test.ts`)

**Interfaces:**
- Produces: `export()` devolve também as chaves `investments` e `financings`; `purge()` devolve também as contagens `investments` e `financings`, apagadas antes de contas e instituições, dentro da transação já existente (idempotente).
- Produces: `InstitutionService.update` atualiza `institution` de `investments` e `financings` do usuário com `institutionId = id`, na mesma `prisma.$transaction` do update da instituição. O follower remoto (`followRename`) continua enquanto `WEALTH_POSITIONS_MODE=remote`.

- [ ] **Step 1: Escrever os testes falhos**
  - `export inclui investimentos e financiamentos do usuário`
  - `purge apaga investimentos e financiamentos antes das contas e devolve as contagens; repetir devolve zeros`
  - `renomear instituição atualiza o texto institution das posições do usuário e não toca nas de outro usuário`
  - `se o update das posições falha, o nome da instituição não muda` (atomicidade)

Run: `npx jest src/modules/internal src/modules/institutions`
Expected: FAIL.

- [ ] **Step 2: Implementar** as mudanças acima.

- [ ] **Step 3: Rodar**

Run: `npx jest src/modules/internal src/modules/institutions && npm run test:integration`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add core-finance-service/src
git commit -m "feat(core): export/purge de LGPD e rename de instituição cobrem investimentos e financiamentos"
```

### Task 7: Script de cópia wealth_db → core_db

**Files:**
- Create: `core-finance-service/src/scripts/wealth-positions-copy.ts` (lógica, exporta `copyPositions`) e `core-finance-service/src/scripts/migrate-wealth-positions.ts` (CLI)
- Test: `core-finance-service/src/test/integration/wealth-positions-copy.test.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface CopyOptions { dryRun: boolean; pruneBefore?: Date; reverse?: boolean }
  export interface CopyReport { investments: TableReport; financings: TableReport }
  export interface TableReport { upserted: number; nulledInstitution: number; nulledAccount: number; skippedExternalConflict: number; pruned: number }
  export async function copyPositions(wealth: pg.Client, core: pg.Client, options: CopyOptions): Promise<CopyReport>;
  ```
- CLI: `WEALTH_DATABASE_URL=… CORE_DATABASE_URL=… npx tsx src/scripts/migrate-wealth-positions.ts [--dry-run] [--prune --freeze-at=<ISO>] [--reverse]`. Mesmo padrão de variáveis do `scripts/migrate-wealth-institutions-to-core.mjs`, com `pg` de `core-finance-service`.

Regras da cópia (decisões que o teste fixa):
- Upsert por `id`, preservando `id`, `created_at` e `updated_at`, numa transação no core; `--dry-run` faz rollback e imprime o relatório.
- `institution_id` só é mantido se existir em `institutions` do core com o mesmo `user_id`; senão vira `NULL` (o texto `institution` fica). Idem `account_id` com `accounts`.
- Se já existe no core uma linha com o mesmo `external_id` e outro `id`, a linha do wealth é ignorada (`skippedExternalConflict`): vale a do core, que veio de um sync mais recente.
- `--prune`: apaga do core as linhas cujo `id` não está no wealth e cujo `created_at` é anterior a `--freeze-at` (apagadas no wealth antes do congelamento). Linhas criadas depois do congelamento no core nunca são apagadas.
- `--reverse` troca origem e destino (rollback do cutover) e copia as colunas como estão, sem validar vínculos (o wealth não tem FK).

- [ ] **Step 1: Escrever o teste de integração** (cria um esquema `wealth_legacy` com o DDL das tabelas do wealth no mesmo Postgres de teste; `wealth` aponta para ele via `search_path`):
  - `copia investimentos e financiamentos preservando id e datas`
  - `institution_id inexistente no core vira NULL e mantém o texto institution` (Review Focus 1)
  - `account_id inexistente no core vira NULL` (Review Focus 1)
  - `rodar duas vezes não duplica nada` (Review Focus 2)
  - `external_id já existente no core com outro id é ignorado e contado` (Review Focus 2)
  - `--prune apaga só o que sumiu do wealth antes do freeze-at e preserva linhas novas do core`
  - `--dry-run não grava nada`
  - `--reverse copia do core para o wealth sem exigir vínculos`

Run: `npm run test:integration`
Expected: FAIL (módulo inexistente).

- [ ] **Step 2: Implementar `copyPositions` e a CLI.** SQL direto com `pg`: `INSERT … ON CONFLICT (id) DO UPDATE` por tabela; os vínculos são validados com `LEFT JOIN` em `institutions`/`accounts` do core.
- [ ] **Step 3: Rodar**

Run: `npm run test:integration`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add core-finance-service/src/scripts core-finance-service/src/test/integration/wealth-positions-copy.test.ts
git commit -m "feat(core): script idempotente de cópia de posições do wealth_db para o core_db"
```

**Marco da Fase 1:** abrir PR, passar o CI, fazer deploy. Nada muda para o usuário (gateway ainda aponta para o wealth, flag em `remote`, tabelas novas vazias).

---

# FASE 2 — Cutover

### Task 8: Release do cutover e runbook

**Files:**
- Modify: `docker/nginx/api-routes.conf` (`investments|financings` entram na regex do core-finance-service; sai o bloco do wealth) e `docker/nginx/nginx.local.conf` (os dois `location` passam para `core-finance-service:3002`)
- Modify: `ai-service/src/modules/chat/tools/tool-catalog.ts`, `tool-executor.ts`, `src/lib/tools-http.client.ts`, `src/config/env.ts` (+ `tools.test.ts`, `chat.service.test.ts`, `chat.routes.test.ts`)
- Modify: `auth-service/src/lib/user-data-domains.ts` (+ `user-data-domains.test.ts`, `src/test/integration/privacy-lgpd.test.ts`, `helpers/downstream.ts`)
- Modify: `docs/open-finance.md`, `docs/ai-chat.md` (fluxos com o wealth)

**Interfaces:**
- Consumes: `POST /internal/ai-tools/investments|financings` do core (Task 5) e `WEALTH_POSITIONS_MODE=local` (Task 2).
- Produces: no ai-service, `ToolTarget`, `wealthToolsClient` e `wealthConfigured` deixam de existir; as duas ferramentas de patrimônio apontam para o cliente do core e continuam exigindo `FEATURE_KEYS.WEALTH_MANAGEMENT`. No auth-service, `defaultUserDataDomains()` perde a entrada `wealth-service`.

- [ ] **Step 1: Ajustar os testes do ai-service e do auth-service primeiro.** Casos novos: `as ferramentas de investimentos e financiamentos chamam o core-finance-service`, `get_investments continua oculta sem a feature wealth_management`, `defaultUserDataDomains não inclui wealth-service`. Rodar e ver FAIL.

Run: `cd ai-service && npx jest src/modules/chat` e `cd auth-service && npx jest src/lib/user-data-domains.test.ts`

- [ ] **Step 2: Implementar as mudanças de ai-service, auth-service e nginx.**

Run: os mesmos comandos do Step 1, mais `npm run test:integration` em `auth-service` e `ai-service`.
Expected: PASS. `grep -rn "WEALTH_SERVICE_URL\|wealth-service" ai-service/src auth-service/src` não devolve nada (a feature key `wealth_management` fica).

- [ ] **Step 3: Commit e PR do release de cutover**

```bash
git add ai-service auth-service docker docs
git commit -m "feat(cutover): gateway, ai-service e auth-service passam a usar o patrimônio do core"
```

- [ ] **Step 4: Executar o runbook em produção (manual, nesta ordem).**

  1. Pré-condições: Fase 1 em produção e estável; `scripts/migrate-wealth-institutions-to-core.mjs` já rodou (conferir que `institutions` do core tem as instituições de todos os usuários que têm posições); `pg_dump` de `wealth_db` e de `core_db` guardados.
  2. Cópia a quente, sem congelar nada: `npx tsx src/scripts/migrate-wealth-positions.ts --dry-run`; ler o relatório (`nulledInstitution`, `nulledAccount`, `skippedExternalConflict`) e, se estiver coerente, rodar sem `--dry-run`.
  3. Congelar: no gateway, responder 503 JSON em `^/(investments|financings)(/|$)`. Registrar `FREEZE_AT=$(date -u +%FT%TZ)`.
  4. Deploy do release do cutover com `WEALTH_POSITIONS_MODE=local` no core (a partir daqui o sync do Open Finance e a exclusão de conta usam o core), mais ai-service, auth-service e nginx.
  5. Cópia final: `npx tsx src/scripts/migrate-wealth-positions.ts --prune --freeze-at=$FREEZE_AT`.
  6. Reabrir: remover o 503; as rotas já apontam para o core.
  7. Verificar: `scripts/smoke-test.sh` (`/api/investments` responde 200, 401 ou 403); comparar contagens de `investments` e `financings` por usuário entre `wealth_db` e `core_db`; abrir Investimentos e Financiamentos no app; criar e excluir um investimento; excluir uma conta `investment` com posições e ver o 409; rodar um sync do Open Finance e ver as posições atualizarem sem duplicar; pedir uma exportação de LGPD de teste e ver as posições nela.
  8. Soak de até 14 dias com o `wealth-service` no ar e sem tráfego. Rollback dentro do soak: 503 no gateway, `npx tsx … --reverse`, reverter imagens e nginx, `WEALTH_POSITIONS_MODE=remote`, reabrir.

**Marco da Fase 2:** produção servindo patrimônio pelo core; wealth ocioso.

---

# FASE 3 — Contract (só depois do soak)

### Task 9: Remover o wealth-service

**Files:**
- Delete: `wealth-service/` inteiro, `core-finance-service/src/lib/wealth-service.client.ts` (+ teste), `scripts/migrate-wealth-institutions-to-core.mjs`, `core-finance-service/src/scripts/*wealth*` e o teste de integração do script
- Modify: `core-finance-service/src/config/env.ts` (remover `WEALTH_SERVICE_URL`, `WEALTH_POSITIONS_MODE` e a regra que exige a URL), `positions-gateway.ts` (some o ramo remoto; `getPositionsGateway` e a interface podem ser substituídos pelo uso direto de `localPositionsGateway`), `institution.service.ts` (sai o follower remoto), `account.service.ts`
- Modify: `core-finance-service/docker-compose.yml` (linha 37), `docker/docker-compose.prod.yml` (linhas 17, 54 e o bloco `wealth-service`), `docker/postgres/init-multiple-dbs.sh`
- Modify: `.github/workflows/ci.yml` (filtro e matriz), `cd.yml` (filtro e lista de serviços), `security.yml`, `.github/dependabot.yml` (2 entradas)
- Modify: `scripts/start-stack.sh`, `start-stack.ps1`, `smoke-test.sh` (rótulo), `deploy-remote.sh`, `deploy-diagnostics.sh`, `generate-internal-keys.mjs`
- Modify: `billing-service/src/modules/internal/internal-subscriptions.routes.ts` (`SUBSCRIPTION_READERS` e `FAMILY_READERS` perdem `wealth-service`) e seus testes
- Modify: `AGENTS.md` (raiz), `core-finance-service/AGENTS.md` e `CLAUDE.md` (novos módulos), `RELATORIO_ARQUITETURA_SISTEMA.md`, `docs/stack-runtime.md`, `docs/ci-cd.md`, `e2e/README.md`
- Não tocar: `.gitleaksignore` (referencia commits antigos) e docs históricos em `docs/security/` e `docs/superpowers/`.

**Interfaces:**
- Consumes: Fase 2 concluída; 14 dias sem tráfego no wealth; dump final de `wealth_db` feito e depois descartado, conforme o ADR.

- [ ] **Step 1: Pré-verificação.** Nos logs do gateway, nenhuma requisição chegou ao `wealth-service` no período; `core_db` tem as contagens esperadas.
- [ ] **Step 2: Remover o código e a infra** dos arquivos acima. Em produção, gerar de novo o mapa `INTERNAL_JWT_PUBLIC_KEYS` sem o `wealth-service` e remover `WEALTH_SERVICE_INTERNAL_JWT_PRIVATE_KEY` do `.env` do host.
- [ ] **Step 3: Verificar a ausência de resíduos**

Run: `grep -rIn "wealth-service\|WEALTH_SERVICE\|WEALTH_POSITIONS_MODE\|:3005" --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=build --exclude-dir=coverage .`
Expected: só ocorrências em `.gitleaksignore`, `docs/security/**` e `docs/superpowers/**`.

- [ ] **Step 4: Suíte completa e CI**

Run: `cd core-finance-service && npm run test:coverage && npm run test:integration`, depois `billing-service`, `auth-service` e `ai-service` com `npm test`.
Expected: PASS, com cobertura do core acima de 90%. O pipeline do PR roda sem o job do wealth.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: aposenta o wealth-service (patrimônio agora vive no core-finance-service)"
```

- [ ] **Step 6: Descarte do banco (manual, depois do merge e do deploy).** `DROP DATABASE wealth_db;` depois de confirmar que não há conexões e que o dump foi guardado só pelo tempo da política de backup. Remover o container, a imagem e a porta 3005.

---

## Self-review

- **Cobertura da decisão:** FKs reais (T1), módulos (T3-T4), Open Finance e exclusão de conta locais (T2), rename na transação (T6), ai-tools (T5), LGPD (T6, T8, T9), migração de dados (T7, T8), infra, CI e docs (T8-T9), rollback (T8 Step 4 item 8).
- **Consistência de tipos:** `PositionsGateway`, `getPositionsGateway`, `localPositionsGateway`, `LocalPositionsGateway`, `copyPositions`, `CopyOptions` aparecem com os mesmos nomes onde são produzidos e consumidos. A dependência `wealth` vira `positions` em T2, e T9 só a menciona como removida.
- **Review Focus:** itens 1 e 2 → T7; 3 e 5 → T3; 4 → T6.
- **Não verificado nesta análise:** o comportamento exato do `billingFeatureGateClient.hasFeatureAccess` do core quando o billing cai (por isso o teste da T3 decide se o `checkFeature` muda); o relatório real de `nulledInstitution` dos dados de produção (sai do `--dry-run` do runbook).
