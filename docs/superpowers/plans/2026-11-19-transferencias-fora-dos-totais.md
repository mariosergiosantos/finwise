# Transferências fora dos totais Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Detectar transferências entre contas próprias (pareamento automático com indício, sugestão para o resto), registrar o motivo da exclusão dos totais, impedir filtro esquecido e aplicar ao histórico com dry-run.

**Architecture:** Regras puras de detecção (`transfer-detection.rules.ts`) alimentam um service que marca, sugere e desfaz. A flag `excludedFromTotals` continua sendo o único filtro das somas; o motivo vira coluna nova. Sugestões são persistidas (`transfer_suggestions`) e resolvidas por 3 endpoints; o hub mostra uma faixa e um diálogo na página de Transações.

**Tech Stack:** Node/Fastify 5, Prisma, Zod, Jest (core-finance-service); React 18, TanStack Query, Vitest (finwise-hub).

**Spec:** `docs/superpowers/specs/2026-11-19-transferencias-fora-dos-totais-design.md`

## Global Constraints

- Migrations aditivas (expand/contract): só colunas/tabelas/enums novos e anuláveis; nada de drop ou NOT NULL.
- Valor exato e até 2 dias de distância (dias de calendário, `transactionDate` é `@db.Date`); pareamento só em `scope self`, só entre contas do mesmo usuário.
- Saída em conta `credit_card` nunca é transferência (descartada, nem vira sugestão).
- Nome do titular sozinho **nunca** marca automático; só PIX/TED enviado (`PIX ENVIADO - DES <nome>`, `Pix enviado para <nome>`), nunca qualquer menção. Nome ausente: a detecção por nome não roda, sem erro.
- Detectadas **não** usam `transferGroupId` (apagar/editar com ele cascateia/trava); usam `exclusionReason` + `pairedTransactionId`.
- A palavra do usuário vence: desmarcar à mão desmarca as duas pontas e grava `dismissed`.
- Nada de nome do titular em log. Textos de UI em pt-BR. Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Tabela nova com dado do usuário entra no export e no purge LGPD.
- Cobertura ≥ 90% no core e no hub; `node .claude/scripts/check-affected.mjs` verde antes do PR.

## Review Focus

1. Usuário desmarca uma transação marcada pela detecção e o próximo sync a remarca (Task 6 pina).
2. Uma saída casa com duas entradas de mesmo valor (ambíguo): nunca automático (Task 2).
3. Apagar uma ponta detectada deixaria a outra escondida dos totais para sempre (Task 6: parceira volta a contar).
4. Re-sync/backfill repetido duplica sugestões ou desfaz decisão do usuário (Task 3: idempotência).
5. Visão família/membro: API de sugestões não vaza dados e a faixa some (Tasks 7 e 11).

---

### Task 1: Schema e migration

**Files:**
- Modify: `core-finance-service/prisma/schema.prisma`
- Create: `core-finance-service/prisma/migrations/20261119120000_add_transfer_detection/migration.sql`

**Interfaces:**
- Produces: enum `ExclusionReason { bill_payment own_transfer investment goal_contribution manual }`; `Transaction.exclusionReason ExclusionReason?` (`exclusion_reason`), `Transaction.pairedTransactionId String? @db.Uuid` (`paired_transaction_id`, sem FK); `Account.holderName String? @db.VarChar(120)` (`holder_name`); enums `TransferSuggestionKind { pair self_pix }`, `TransferSuggestionStatus { pending accepted dismissed }`; model `TransferSuggestion` (`transfer_suggestions`): `id`, `userId`, `kind`, `status @default(pending)`, `expenseId Uuid`, `incomeId Uuid?`, `reason ExclusionReason`, `createdAt`, `resolvedAt DateTime?`, `@@unique([expenseId, incomeId])`, `@@index([userId, status])`.

- [ ] **Step 1: Editar `schema.prisma`** com os itens acima. A unicidade de `self_pix` (`incomeId` nulo; NULL é distinto no Postgres) vai num índice parcial no SQL: `CREATE UNIQUE INDEX transfer_suggestions_expense_self_pix_key ON transfer_suggestions (expense_id) WHERE income_id IS NULL;`.
- [ ] **Step 2: Criar o SQL à mão**, no estilo das migrations existentes (`CREATE TYPE`, `ALTER TABLE ... ADD COLUMN` todas anuláveis, `CREATE TABLE`, índices, o índice parcial). Conferir contra o Prisma: `DATABASE_URL=postgresql://postgres:postgres@localhost:5432/core_db npx prisma migrate diff --from-schema-datamodel <schema da HEAD> --to-schema-datamodel prisma/schema.prisma --script` e comparar (o índice parcial é a única diferença esperada).
- [ ] **Step 3:** `npx prisma generate && npx tsc --noEmit`. Expected: sem erros.
- [ ] **Step 4:** `npx prisma migrate deploy` no `core_db` local. Expected: migration aplicada.
- [ ] **Step 5: Commit** `feat(core): schema de detecção de transferências`.

### Task 2: Regras puras de detecção

**Files:**
- Create: `core-finance-service/src/modules/transfer-detection/transfer-detection.rules.ts`, `transfer-detection.rules.test.ts`

**Interfaces:**
- Produces:
  - `interface TransferCandidate { id: string; accountId: string; accountType: AccountType; type: 'expense' | 'income'; amountCents: number; date: string /* YYYY-MM-DD */; description: string }`
  - `type PairEvidence = 'bill_payment' | 'transfer_text' | 'holder_name'`
  - `interface PairVerdict { expenseId: string; incomeId: string; reason: 'bill_payment' | 'own_transfer'; evidence: PairEvidence | null }`
  - `interface DetectionResult { autoPairs: PairVerdict[]; suggestedPairs: PairVerdict[]; selfPix: Array<{ transactionId: string }>; discardedCardPurchases: Array<{ expenseId: string; incomeId: string }> }`
  - `detectTransfers(candidates: TransferCandidate[], holderNames: string[]): DetectionResult`
  - `extractSentPixName(description: string): string | null` (só `PIX ENVIADO - DES <nome> ...` e `Pix enviado para <nome>`)
  - `matchesHolderName(citedName: string, holderName: string): boolean` (sem acento, minúsculas, por palavras; mesmo primeiro nome e ≥ 2 palavras na ordem, um é prefixo do outro)
- Consumes: padrões de fatura de `open-finance.mappers.ts` (`CARD_PAYMENT_DESCRIPTION` e afins): exportar o que precisar, sem duplicar a regex.

- [ ] **Step 1: Testes** (nomes e valores exatos, dados reais do dry-run):
  - `pareia pagamento de fatura: Bradesco 523,70 "PAGTO ELETRON COBRANCA - BANCO XP S.A" + cartão XP "Pagamentos Validos Normais"` → `autoPairs`, `reason: 'bill_payment'`, `evidence: 'bill_payment'`
  - `pareia "Transferência enviada/recebida" XP→XP 156,99` → auto, `own_transfer`
  - `descarta compra no cartão: PERSONNALITE R$ 50 "BECO HEXAGONAL" × "Pix recebido Andreia" itaú` → só em `discardedCardPurchases`; idem R$ 40 estacionamento, 2 dias
  - `boleto itaú 1.070,16 × "PIX RECEBIDO - REM VALDEMIR" bradesco, mesma data` → `suggestedPairs` (sem indício), não auto
  - `ambíguo: uma saída casa com duas entradas de mesmo valor` → as duas em `suggestedPairs`, nenhuma auto, mesmo com indício
  - `3 dias de distância não pareia`; `valor 100,01 × 100,00 não pareia`; `mesma conta não pareia`
  - `PIX ENVIADO - DES MARIO SERGIO ALMEIDA` com holder `Mario Sergio Almeida Santos` → `selfPix`; `Pix enviado para Mario Sergio Almeida Santos` também
  - `"Wellhub Mario Sergio A" não é selfPix`; holder `[]` → sem `selfPix` e sem pareamento por nome, sem lançar erro
  - `nome do titular sozinho sem par 1:1 nunca é auto`
- [ ] **Step 2:** `npx jest src/modules/transfer-detection/transfer-detection.rules.test.ts`. Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implementar** as funções acima. Pareamento: indexar entradas por `amountCents`; candidatos = diferença de dias ≤ 2 e `accountId` diferente; saída com `accountType === 'credit_card'` vai para `discardedCardPurchases`; um par é auto só se 1:1 (grau 1 nos dois lados) e tem indício; indício `holder_name` exige que a descrição de uma ponta passe em `extractSentPixName` + `matchesHolderName`. Motivo: `bill_payment` se a entrada é `credit_card` com saída de fatura, senão `own_transfer`.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): regras de detecção de transferências`.

### Task 3: Service de detecção, sugestões e desfazer

**Files:**
- Create: `core-finance-service/src/modules/transfer-detection/transfer-detection.service.ts`, `transfer-detection.service.test.ts`

**Interfaces:**
- Consumes: `detectTransfers`, `TransferCandidate` (Task 2); modelos da Task 1.
- Produces:
  - `interface DetectionReport { applied: boolean; autoPairs: ReportPair[]; suggestedPairs: ReportPair[]; selfPix: ReportItem[]; discardedCardPurchases: ReportPair[]; changedTransactionIds: string[] }` com `ReportPair { expense: ReportItem; income: ReportItem; reason; evidence }` e `ReportItem { id; date; amount; description; accountName }`
  - `class TransferDetectionService { constructor(deps?: { now?: () => Date }); detectForUser(userId: string, opts?: { sinceDays?: number; apply?: boolean }): Promise<DetectionReport>; resolveSuggestion(userId: string, suggestionId: string, action: 'accept' | 'dismiss'): Promise<{ ok: true } | { notFound: true }>; unflagPair(userId: string, transactionId: string): Promise<void>; undo(userId: string, transactionIds: string[]): Promise<void> }`; `export const transferDetectionService`
  - `sinceDays` ausente = todo o histórico; `apply` ausente = `false` (dry-run).

- [ ] **Step 1: Testes** (prisma mockado, padrão dos outros `*.service.test.ts`):
  - `detectForUser sem apply não grava nada e devolve o relatório`
  - `apply marca as duas pontas: excludedFromTotals true, exclusionReason, pairedTransactionId cruzado, sem transferGroupId`
  - `não considera candidatas já excluídas, com transferGroupId ou de conta de outro usuário`
  - `só lê transações dos últimos sinceDays dias quando informado`
  - `idempotente: rodar duas vezes não duplica sugestões e não toca em dismissed`
  - `par ou selfPix com sugestão dismissed é ignorado`
  - `holderNames vem de Account.holderName das contas do usuário (nulos ignorados)`
  - `resolveSuggestion accept marca a transação e recusa as outras sugestões da mesma saída/entrada; dismiss só grava dismissed; sugestão de outro usuário → notFound`
  - `unflagPair desmarca a transação e a parceira, limpa pairedTransactionId e grava dismissed para as duas`
  - `undo reverte excludedFromTotals, exclusionReason e pairedTransactionId dos ids informados`
- [ ] **Step 2:** `npx jest src/modules/transfer-detection/transfer-detection.service.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar**. Escritas em `prisma.$transaction`; sugestões via `upsert` por (`expenseId`,`incomeId`) sem sobrescrever `status`; `self_pix` usa `findFirst` por `expenseId` + `incomeId: null`. Valores convertidos para centavos inteiros antes das regras.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): service de detecção de transferências`.

### Task 4: Motivo da exclusão nos fluxos existentes

**Files:**
- Modify: `core-finance-service/src/modules/transactions/transfer-legs.ts`, `open-finance/open-finance.mappers.ts`, `reconciliation/reconciliation.service.ts:266`, `transactions/transaction.service.ts` (update, linhas ~571-604), `transactions/transaction.schema.ts`
- Test: os `.test.ts` vizinhos de cada um

**Interfaces:**
- Consumes: enum `ExclusionReason` (Task 1).
- Produces: `exclusionReasonFor(transaction: PluggyTransaction): ExclusionReason | null` em `open-finance.mappers.ts`; `MappedTransaction.exclusionReason`; `transferLeg` passa a gravar `exclusionReason: shared.goalContributionId ? 'goal_contribution' : 'own_transfer'`.

- [ ] **Step 1: Testes**: `transferLeg grava own_transfer e, com goalContributionId, goal_contribution`; `exclusionReasonFor: pagamento de fatura → bill_payment, same-person/investments → own_transfer/investment, YIELD → null`; `mapTransaction inclui exclusionReason`; conciliação grava `bill_payment`; `update com excludedFromTotals true grava manual e com false limpa exclusionReason e chama unflagPair`.
- [ ] **Step 2:** `npx jest src/modules/transactions src/modules/open-finance src/modules/reconciliation`. Expected: FAIL nos novos.
- [ ] **Step 3: Implementar**. Em `updateExisting` (sync) `exclusionReason` fica fora do update, como `excludedFromTotals` (decisão do usuário vale). Na criação o motivo vem do mapper.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): registra o motivo da exclusão dos totais`.

### Task 5: Nome do titular da conta (Open Finance)

**Files:**
- Modify: `core-finance-service/src/lib/pluggy.client.ts` (`PluggyAccount`), `open-finance/open-finance.mappers.ts` (`mapAccount`, `MappedAccount`), `open-finance/open-finance.sync.service.ts` (`syncAccount`)
- Test: `open-finance.mappers.test.ts`, `open-finance.sync.service.test.ts`

**Interfaces:**
- Produces: `PluggyAccount.owner?: string | null`; `MappedAccount.holderName: string | null`.

- [ ] **Step 1: Verificar a fonte** com `mcp__pluggy-docs__search_docs` ("account owner") e, se possível, uma leitura real de `/accounts` do item do usuário local; anotar no commit se `owner` vem preenchido. **Se o campo não existir ou vier vazio na conta real, parar e avisar o usuário** (a alternativa aprovada em aberto é um campo de nome completo no perfil).
- [ ] **Step 2: Testes**: `mapAccount lê owner → holderName (trim, null se vazio)`; `syncAccount grava holderName no create e no update`.
- [ ] **Step 3:** `npx jest src/modules/open-finance`. Expected: FAIL.
- [ ] **Step 4: Implementar**; `holderName` nunca aparece em log nem no relatório do dry-run (só o resultado do match).
- [ ] **Step 5:** mesmo comando. Expected: PASS. **Commit** `feat(core): guarda o titular das contas conectadas`.

### Task 6: Gatilhos de detecção e regras de decisão do usuário

**Files:**
- Modify: `open-finance/open-finance.sync.service.ts` (fim de `syncFromItem`), `transactions/transaction.service.ts` (`processUpload` ao final; `delete` ~690-705; `update`), `app.ts`/composição conforme o padrão de deps do sync
- Test: `open-finance.sync.service.test.ts`, `transaction.service.test.ts`

**Interfaces:**
- Consumes: `transferDetectionService.detectForUser(userId, { sinceDays: 7, apply: true })`, `unflagPair(userId, transactionId)` (Task 3).

- [ ] **Step 1: Testes**:
  - `syncFromItem chama detectForUser(userId, { sinceDays: 7, apply: true }) depois das contas` e `falha da detecção não derruba o sync (loga e segue)`
  - `processUpload chama detectForUser ao terminar`
  - `delete de transação com pairedTransactionId desmarca a parceira (volta a contar) e grava dismissed`
  - `desmarcar à mão uma transação marcada pela detecção e rodar detectForUser de novo não a remarca` (Review Focus 1)
- [ ] **Step 2:** `npx jest src/modules/open-finance src/modules/transactions`. Expected: FAIL.
- [ ] **Step 3: Implementar**; detecção sempre em `try/catch` com log sem dados pessoais.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): roda a detecção após sync e importação`.

### Task 7: API de sugestões

**Files:**
- Create: `core-finance-service/src/modules/transfer-detection/transfer-suggestions.controller.ts`, `transfer-suggestions.schema.ts`, `transfer-suggestions.routes.test.ts`
- Modify: `transactions/transaction.routes.ts` (ou registro próprio em `app.ts`, seguindo o padrão do módulo)

**Interfaces:**
- Produces: `GET /transactions/transfer-suggestions` → `{ data: SuggestionDto[] }` com `SuggestionDto { id; kind: 'pair'|'self_pix'; reason; expense: ReportItem; income: ReportItem | null }` (só `pending`, só do usuário, só `scope self`; em outro escopo devolve `{ data: [] }`); `POST /transactions/transfer-suggestions/:id/accept` e `/dismiss` → `{ ok: true }` ou 404.
- Consumes: `transferDetectionService.resolveSuggestion`.

- [ ] **Step 1: Testes** (padrão `app.inject`): 401 sem token; lista só as do usuário; escopo família → `[]`; accept/dismiss de sugestão de outro usuário → 404; accept chama `resolveSuggestion`; id inválido → 400.
- [ ] **Step 2:** `npx jest src/modules/transfer-detection`. Expected: FAIL.
- [ ] **Step 3: Implementar** com `verifyJWT`, Zod na fronteira, rate limit como as outras rotas de escrita.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): endpoints de sugestões de transferência`.

### Task 8: LGPD

**Files:**
- Modify: `core-finance-service/src/modules/internal/internal-user-data.service.ts` (export e `purge`)
- Test: `internal-user-data.service.test.ts`

- [ ] **Step 1: Testes**: `export inclui transferSuggestions`; `purge apaga transfer_suggestions do usuário e devolve a contagem`.
- [ ] **Step 2:** `npx jest src/modules/internal`. Expected: FAIL.
- [ ] **Step 3: Implementar** (`prisma.transferSuggestion.findMany/deleteMany` dentro do mesmo `$transaction` do purge).
- [ ] **Step 4:** mesmo comando. Expected: PASS. **Commit** `feat(core): sugestões de transferência no export e no purge`.

### Task 9: Script de histórico (dry-run)

**Files:**
- Create: `core-finance-service/scripts/backfill-transfers.ts`, `core-finance-service/src/modules/transfer-detection/backfill-report.ts`, `backfill-report.test.ts`
- Modify: `core-finance-service/package.json` (script `backfill:transfers`: `tsx --env-file=.env scripts/backfill-transfers.ts`)

**Interfaces:**
- Produces: `parseBackfillArgs(argv: string[]): { userId: string | null; apply: boolean; undoFile: string | null }`; `formatReport(report: DetectionReport): string` (tabelas: automáticos, sugestões, PIX do titular, descartados; totais em R$).
- Consumes: `transferDetectionService.detectForUser(userId, { apply })`, `undo`.

- [ ] **Step 1: Testes** de `parseBackfillArgs` (padrão `--dry-run`, `--apply`, `--user <id>`, `--undo <arquivo>`, `--apply` sem `--user` recusado) e de `formatReport` (contém valores formatados, nunca o nome do titular).
- [ ] **Step 2:** `npx jest src/modules/transfer-detection/backfill-report.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implementar**. O script: dry-run por padrão e só imprime; `--apply` grava e escreve `backfill-transfers-<timestamp>.json` com `changedTransactionIds`; `--undo <arquivo>` chama `undo`. Também classifica `exclusionReason` dos já marcados por `transferGroupId`/`goalContributionId`/padrão de fatura (o que não casar fica nulo), dentro do `--apply`.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Rodar o dry-run local do usuário principal** (`npm run backfill:transfers -- --user 298a91f0-b067-48f4-926e-4dbe7b85e279`) e **mostrar a saída ao usuário**. Expected: 6 automáticos (5 faturas XP + XP→XP), os 3 coincidentes como sugestão ou descartados, os 20 PIX do titular como sugestão (Wellhub fora). **Não rodar `--apply` sem aprovação.**
- [ ] **Step 6: Commit** `feat(core): script de histórico de transferências com dry-run`.

### Task 10: Guarda contra filtro esquecido

**Files:**
- Create: `core-finance-service/src/lib/totals-filter-guard.test.ts`
- Modify: as consultas existentes que legitimamente não filtram (anotação)

- [ ] **Step 1: Escrever o teste**: varre `src/**/*.ts` (exceto `*.test.ts`) por `prisma.transaction.(aggregate|groupBy|findMany|count)` e, para cada ocorrência cuja janela de 20 linhas menciona `amount` ou `_sum`, exige `COUNTED_IN_TOTALS`/`excludedFromTotals` na janela **ou** o comentário `// totals-filter: nao-se-aplica (<motivo>)` nas 3 linhas anteriores. Documentar no cabeçalho do teste o limite da heurística.
- [ ] **Step 2:** `npx jest src/lib/totals-filter-guard.test.ts`. Expected: FAIL listando as consultas sem filtro nem anotação.
- [ ] **Step 3: Anotar** cada uma com o motivo real (saldo de conta, listagem, sync, categorização, exportação). Se alguma **soma** receita/despesa de fato sem filtro, **corrigir o filtro** e dizer ao usuário.
- [ ] **Step 4:** mesmo comando. Expected: PASS.
- [ ] **Step 5: Commit** `test(core): guarda contra consulta de soma sem filtro de totais`.

### Task 11: Hub: faixa, diálogo e etiqueta de motivo

**Files:**
- Create: `finwise-hub/src/hooks/useTransferSuggestions.ts`, `finwise-hub/src/components/transactions/TransferSuggestionsDialog.tsx`, testes correspondentes em `src/test/`
- Modify: `finwise-hub/src/pages/Transactions.tsx`, `components/transactions/display-transaction.ts` e `TransactionCard.tsx`, `hooks/useTransactions.ts` (tipo `exclusionReason`)

**Interfaces:**
- Produces: `useTransferSuggestions()` (queryKey `["transfer-suggestions", user?.id, scope]`, `enabled: !!user && scope === 'self'`, `GET /transactions/transfer-suggestions`); `useResolveTransferSuggestion()` (`POST .../:id/accept|dismiss`; no sucesso invalida `["transfer-suggestions"]`, `["transactions"]`, `["transactions-summary"]`, `["dashboard"]`, `["accounts"]`, `["accounts-summary"]`, `["analytics"]`, `["budget-spending"]`); `EXCLUSION_REASON_LABEL: Record<ExclusionReason, string>` ("Pagamento de fatura", "Transferência entre suas contas", "Aplicação", "Aporte em meta", "Marcada por você").
- Consumes: `SuggestionDto` e os 3 endpoints da Task 7.

- [ ] **Step 1: Testes**: hook (não busca fora de `self`; invalidações); diálogo (lista sugestão `pair` e `self_pix`, agrupa por saída com alternativas, Confirmar/"Não é transferência" chamam o hook); página (faixa "N possíveis transferências entre suas contas" só quando N > 0 e escopo próprio; etiqueta do motivo ao lado de "Fora dos totais").
- [ ] **Step 2:** `npm.cmd run test -- src/test/hooks/useTransferSuggestions src/test/components/transactions src/test/pages/Transactions`. Expected: FAIL.
- [ ] **Step 3: Implementar** com `FormDialog` e tokens do tema, no padrão de `TransferDialog.tsx`; largura de celular sem rolagem horizontal.
- [ ] **Step 4:** mesmo comando. Expected: PASS; depois `npm.cmd run test:coverage`, `npm.cmd run lint`.
- [ ] **Step 5: Commit** `feat(hub): sugestões de transferência e motivo da exclusão`.

### Task 12: Docs, verificação e containers

**Files:**
- Modify: `AGENTS.md` (nova linha "Transferências fora dos totais" na tabela de pontos de integração)

- [ ] **Step 1:** Adicionar a linha (detecção em `core-finance-service/src/modules/transfer-detection/`, motivo em `Transaction.exclusionReason`, guarda em `src/lib/totals-filter-guard.test.ts`, spec e plano). `node scripts/check-agent-context.mjs`. Expected: "Contexto de IA ok".
- [ ] **Step 2:** `node .claude/scripts/check-affected.mjs` e `npm run test:coverage` no core. Expected: tudo verde, ≥ 90%.
- [ ] **Step 3:** Aplicar a migration, reconstruir core-finance-service e finwise-hub (Podman, exportando as chaves com prefixo conforme `docs/stack-runtime.md`) e conferir saúde dos containers.
- [ ] **Step 4:** Mostrar o dry-run ao vivo ao usuário e, **só com aprovação explícita**, `--apply` para o usuário principal; conferir no navegador a faixa, o diálogo e os totais (a média mensal cai).
- [ ] **Step 5:** Atualizar a memória do projeto e fazer o commit final `docs: transferências fora dos totais`.
