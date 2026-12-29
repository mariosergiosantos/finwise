# Ajuste manual do mês da fatura - Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** mover uma transação de cartão para outra fatura, pela edição, sem que nada automático desfaça.

**Architecture:** `billing_month_locked_at` marca o `billing_month` escolhido pela pessoa. Escritores automáticos pulam o
mês marcado; leitores que usam a fatura do banco ou o `billingDate` passam a olhar a marca. O `billingDate` não é
sobrescrito pelo ajuste (é o que permite voltar para "Automático").

**Tech Stack:** Fastify 5, Zod 4, Prisma, Jest; React 18, TanStack Query, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-25-ajuste-manual-mes-fatura-design.md`

## Global Constraints

- Migration só aditiva.
- `PUT /transactions/:id` aceita `billingMonth`: `"AAAA-MM"` fixa o mês, `null` volta ao automático, ausente não mexe.
- Só em conta `credit_card` (senão 400). Vale em conta conectada.
- Trocar a conta apaga a marca (o ajuste era da fatura do cartão anterior).
- Textos em pt-BR.

## Review Focus

1. Editar só a descrição ou a data de uma transação ajustada: o mês escolhido continua.
2. Sync do banco (linha atualizada, ou excluída e recriada): o mês escolhido continua.
3. Salvar o ciclo do cartão, backfill e o `--undo` dele: não tocam em linha marcada.
4. Conciliação da fatura de destino enxerga a linha movida; a de origem não.
5. "Automático" numa linha com fatura do banco ou vencimento importado volta ao mês que valia antes.

### Task 1: marca, contrato e edição (core-finance-service)

**Files:** `prisma/schema.prisma`, `prisma/migrations/20261226120000_add_billing_month_lock/migration.sql`,
`transaction.schema.ts`, `transaction.service.ts`, `transaction.service.test.ts`, `transaction.schema.test.ts`.

**Produces:** `Transaction.billingMonthLockedAt DateTime?`; `OpenFinanceTombstone.billingMonth DateTime?` e
`billingMonthLockedAt DateTime?`; `updateTransactionSchema.billingMonth?: string | null`.

- [ ] Testes: fixa o mês (grava `2026-11-01` + marca, sem tocar `billingDate`); vale em `open_finance`; `null` apaga a
  marca e recalcula (fatura vinculada, parcela); não-cartão devolve 400; data muda e o mês marcado fica; troca de
  conta apaga a marca; alerta de orçamento recebe o mês novo; schema recusa `2026-13`.
- [ ] Rodar: falha. Implementar. Rodar: passa. Commit.

### Task 2: escritores automáticos

**Files:** `open-finance.sync.service.ts`, `billing-recalculation.ts`, `billing-backfill.ts` e seus testes.

- [ ] Testes: `updateExisting` não envia `billingMonth` se a linha está marcada; o tombstone guarda e restaura mês e
  marca; `loadRecalculationRows` filtra `billingMonthLockedAt: null`; o `updateMany` do recálculo e do backfill também.
- [ ] Rodar: falha. Implementar. Rodar: passa. Commit.

### Task 3: leitores da fatura

**Files:** `invoice-month.ts`, `transaction.service.ts` (`invoiceDueDateOf`, export), `account.service.ts` (fatura em
aberto), `open-finance.cards.service.ts` (parcelas a vencer) e seus testes.

**Produces:** `statementDate(row: { billingDate: Date; billingMonth?: Date | null; billingMonthLockedAt?: Date | null }): Date`
e `invoiceMonthWhere` em `invoice-month.ts`.

- [ ] Testes: linha marcada entra pelo `billingMonth` (conciliação, visão por fatura, fatura em aberto, parcelas);
  `invoiceDueDate` e a coluna de vencimento do CSV usam mês + ciclo e ignoram a fatura vinculada.
- [ ] Rodar: falha. Implementar. Rodar: passa. Commit.

### Task 4: tela (finwise-hub)

**Files:** `pages/Transactions.tsx`, `lib/billing-month.ts`, `hooks/useTransactions.ts`,
`components/transactions/display-transaction.ts`, testes.

**Consumes:** `billingMonth` e `billingMonthLockedAt` da listagem; `PUT` com `billingMonth`.

**Produces:** `billingMonthOptions(current: string): Array<{ value: string; label: string }>` (`AAAA-MM`, dois meses
para cada lado, rótulo `billingMonthLabel`).

- [ ] Testes: campo "Mês da fatura" só em cartão, habilitado em conta conectada; escolher um mês envia `billingMonth`;
  salvar sem mexer não envia; linha marcada mostra o mês e "Automático" envia `null`.
- [ ] Rodar: falha. Implementar. Rodar: passa. Commit.

### Task 5: integração, docs e verificação

- [ ] Teste de integração em `src/test/integration/transactions.test.ts`: fixar, listar no mês novo, salvar o ciclo,
  continuar no mês novo, voltar ao automático.
- [ ] Skill `finance-domain-rules` e linha do `billing_month` no `AGENTS.md`.
- [ ] `node .claude/scripts/check-affected.mjs`; revisão por `code-reviewer`; reconstruir os containers afetados.
