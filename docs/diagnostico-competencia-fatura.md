# Diagnóstico: fluxo atual de competência de fatura

Somente leitura. Documento do passo 1 do plano (mapear como transações de cartão são armazenadas e filtradas por mês hoje). Nenhum arquivo de código foi alterado.

## Como funciona hoje

### 1. Armazenagem (schema)

`core-finance-service/prisma/schema.prisma`

- `Account` (linhas 301-351): o cartão guarda o ciclo em dois campos distintos:
  - `closingDay` / `dueDay` (linhas 332-333, `closing_day` / `due_day`, SmallInt) — ciclo do cartão **manual**;
  - `closeDate` / `dueDate` (linhas 329-330) — datas da fatura que o banco informa para cartão **conectado** (Open Finance).
  - O comentário da linha 331 é explícito: "Ciclo do cartao MANUAL (o conectado traz as datas do banco acima)".
- `Transaction` (linhas 353-430):
  - `transactionDate` (linha 363) — data da compra;
  - `billingDate` (linha 364) — mês de competência da fatura, `@default(dbgenerated("CURRENT_DATE"))`, ou seja, se ninguém calcular, cai na data da compra;
  - `billId` (linha 374) + relação `bill` (linha 408) — vínculo com a fatura do banco;
  - `installmentNumber` / `installmentsTotal` (linhas 375-376) — parcelas;
  - índices `@@index([userId, transactionDate(sort: Desc)])` (415) e `@@index([userId, billingDate(sort: Desc)])` (416) — ambos indexados.
- `CreditCardBill` (linhas 499-517): fatura do banco, chave `externalId` única, `dueDate` e `totalAmount`; `@@index([userId, dueDate(sort: Desc)])`.

Conclusão: o schema **já tem** os campos necessários (`closing_day`, `due_day`, `billing_date`, `bill_id`). Não falta coluna.

### 2. Cálculo de `billingDate` na criação manual

`core-finance-service/src/modules/transactions/transaction.service.ts`

- `cardBillingDate()` (linhas 478-487): só calcula quando `type === 'credit_card'` **e** `source === 'manual'` **e** `closingDay`/`dueDay` preenchidos; senão devolve `undefined`.
- `create()` linha 515: `billingDate = body.billingDate ?? cardBillingDate(...) ?? body.transactionDate` — a precedência é: o que o chamador informou (parcelas) > cálculo do ciclo > data da compra.
- `update()` linhas 797-809: recalcular só quando data ou conta **mudam de fato** (comentário TX-05 na linha 801), para não tirar da fatura linha importada com `billingDate` próprio.
- A regra em si está em `core-finance-service/src/modules/accounts/card-cycle.ts`, função `invoiceDueDate(purchaseDate, closingDay, dueDay)` (linhas 23-33):
  - compra até o dia de fechamento (inclusive) → fatura que fecha neste mês; depois → mês seguinte (linhas 28-29);
  - vencimento no mês do fechamento quando `dueDay > closingDay`, senão no mês seguinte (linha 30);
  - dia inexistente no mês (31 em fevereiro) vira o último dia do mês (`daysInMonth`, linha 1-2, aplicado nas linhas 28 e 32).
  - Casos cobertos por `card-cycle.test.ts`: antes/depois do fechamento (linhas 7-12), vencimento antes do fechamento (17-18), virada de ano (22), fevereiro (26-27), fechamento dia 31 em abril (31).

### 3. Filtro por mês (listagem, resumo, exportação)

`core-finance-service/src/modules/transactions/invoice-month.ts`

- `monthRangeFilter` (3-11) e `monthSpanFilter` (14-19): faixa UTC `[1º dia, último instante]`.
- `listRangeFilter` (25-34): período de vários meses quando há `end_year`/`end_month`, senão mês/ano.
- `invoiceMonthWhere(range)` (40-42): `{ OR: [{ bill: { dueDate: range } }, { billId: null, billingDate: range }] }` — mês pela fatura do banco quando vinculada, senão pelo `billingDate`.

`transaction.service.ts`, `applyListFilters()` (linhas 48-60):
- `view === 'invoice'` → usa `invoiceMonthWhere` (linha 56);
- **qualquer outra view (padrão)** → `where.transactionDate = range` (linha 58). O comentário da linha 50 diz: "Padrao: mes da compra (ou da parcela). A visao por fatura serve para conferir o total de uma fatura do cartao."

Ou seja: a competência por fatura existe e está correta no backend, mas só é usada quando o chamador pede explicitamente `view=invoice`.

### 4. Cartão conectado (Open Finance)

`core-finance-service/src/modules/open-finance/open-finance.mappers.ts`

- `resolveBillingDate()` (linhas 107-110): usa `creditCardMetadata.billForecastDate` como `billingDate` (dia 1º do mês previsto); sem previsão, cai na `transactionDate`.
- `mapTransaction()` linha 126 aplica isso. Teste: `open-finance.mappers.test.ts` linhas 69-82.

`core-finance-service/src/modules/open-finance/open-finance.sync.service.ts`

- `syncBills()` (linha 369) cria/atualiza `CreditCardBill` a partir das faturas do banco e devolve um `Map` de `billId`;
- `upsertTransactions()` (linhas 263-271, 491-526) grava `billId` na transação quando o provedor informa `creditCardMetadata.billId`.

`core-finance-service/src/modules/accounts/credit-card-overview.ts`

- `estimateOpenBill()` (linhas 66-75) agrupa por `monthKey(transaction.billingDate)` — a visão do cartão em aberto já usa competência de fatura, não data de compra.
- `openBillMonth()` (60-64): mês seguinte ao vencimento da última fatura fechada.

### 5. Conciliação com a fatura do banco

`core-finance-service/src/modules/reconciliation/reconciliation.service.ts`

- `analyze()` (linhas ~120-220): só para conta de cartão (linha 120); valida que o arquivo é da fatura do mês pedido (125-130); busca as faturas do banco no mês (`creditCardBill.findMany` com `dueDate: range`, linhas 133-136) e soma `totalAmount` como total esperado;
- as transações do app que entram na comparação vêm de `invoiceMonthWhere(range)` (linha 155) — ou seja, a conciliação **já** compara por competência de fatura;
- `apply()` (linhas 227+): lock advisory por conta+mês (linha 238), cria `ImportedFile` com `referenceMonth`/`referenceYear` (linhas 344-345) e insere as linhas faltantes com `billingDate = 1º dia do mês da fatura` (linha 350) e `billId = analysis.billId` (linha 366);
- linha 363-364: parcela importada mantém a `transactionDate` da compra original, mas fica no mês da fatura.

### 6. Outros caminhos que gravam `billingDate`

- `recurring.service.ts` linhas 310-311: lançamento fixo/parcelado gera `billingDate = date` (a própria data da ocorrência) — não passa por `cardBillingDate`.
- `transaction.service.ts` linha 1046 (importação): `billingDate: transactionDate`.
- `core-finance-service/scripts/backfill-installments.ts` linhas 41-48: backfill de parcelas que já existe no projeto.
- `installment-backfill.ts` linha 44: só age quando `billingDate` está em mês **posterior** ao de `transactionDate`.

## Resumo

| Etapa | Onde | Usa competência de fatura? |
|---|---|---|
| Armazenagem | `schema.prisma` Account 332-333, Transaction 364/374 | sim, campos existem |
| Cálculo manual | `transaction.service.ts` `cardBillingDate` 478-487 + `card-cycle.ts` `invoiceDueDate` | sim (só cartão manual com ciclo) |
| Conectado | `open-finance.mappers.ts` `resolveBillingDate` 107-110 | sim (`billForecastDate`) |
| Filtro padrão | `transaction.service.ts` `applyListFilters` 58 | **não** — usa `transactionDate` |
| Filtro `view=invoice` | `invoice-month.ts` `invoiceMonthWhere` 40-42 | sim |
| Conciliação | `reconciliation.service.ts` 155, 350, 366 | sim |
| Visão do cartão | `credit-card-overview.ts` `estimateOpenBill` 69 | sim |
| Recorrente/parcelado | `recurring.service.ts` 311 | não (data = competência) |
| Importação | `transaction.service.ts` 1046 | não |

O problema relatado (compra 29/11 caindo no orçamento de novembro) não é falta de regra: a regra existe e está testada. O que falta é os consumidores (orçamento, listagem padrão, exibição no hub) usarem `billingDate`/fatura em vez de `transactionDate`. Isso é o objeto do passo 2.

## Pontos fora da regra

Todo lugar abaixo agrupa, filtra ou exibe por `transactionDate` em vez de `billingDate`/fatura. Efeito descrito com o exemplo do relatório: compra em 29/11 com fatura fechando em 10/11 (ou seja, competência dezembro).

### Backend — agregações por mês

| Local | O que faz | Efeito |
|---|---|---|
| `analytics.service.ts:211` `getBudgetVariance` | soma despesas do mês por `transactionDate` | a compra 29/11 conta no orçamento de **novembro**, não em dezembro |
| `analytics.service.ts:247` `getBudgetSpending` | gasto por categoria no mês por `transactionDate` | mesma compra aparece em novembro no gasto por categoria |
| `analytics.service.ts:280` `getSummary` | receitas/despesas dos últimos 6 meses por `transactionDate` | o mês da fatura fica defasado em relação ao mês de compra |
| `analytics.service.ts:320` e `:329` `getOverview` | bloco "O que mudou" do mês e comparação com meses anteriores | a comparação mês a mês usa competência de compra |
| `analytics.service.ts:68` `getRule503020` | regra 50/30/20 do mês por `transactionDate` | a fatia do mês ignora a fatura |
| `analytics.service.ts:124` `getSaaSHunter` | assinaturas dos últimos 90 dias por `transactionDate` | recorte por data de compra (janela de 90 dias, não mês) |
| `analytics/insights/insights-context.service.ts:169-171` | `groupBy(['transactionDate'])` dos últimos 12 meses | meses com movimento e contagem saem por data de compra |
| `ai-tools/ai-tools.service.ts:170` `buildWhere` | filtro de período das ferramentas de IA | pergunta "gastos de novembro" responde por compra |
| `ai-tools/ai-tools.service.ts:273` `keyOf` (`groupBy: 'month'`) | chave do agregado por mês = `transactionDate.slice(0,7)` | o agregado por mês agrupa por compra |
| `goals/goal.service.ts:681` `computeDerivedAmount` | soma transações da meta por `transactionDate` | meta de gasto por categoria usa data de compra |
| `budgets/budget-alert.service.ts:27`, `:45`, `:62` | escolhe o mês do orçamento a partir de `input.transactionDate` | o alerta compara contra o orçamento do mês da **compra** |
| `budgets/budget-alert.service.ts:103` `sumExpenses` | soma o gasto já feito no mês por `transactionDate` | o total exibido no alerta é por compra; a compra 29/11 estoura o orçamento de novembro |

### Backend — gravação de `billingDate`

| Local | O que faz | Efeito |
|---|---|---|
| `transaction.service.ts:1046` (importação de arquivo) | `billingDate: transactionDate` | linha importada de cartão nunca tem competência de fatura; fica na data da compra |
| `recurring.service.ts:311` `generateNext` | `billingDate: date` (a data da ocorrência) | lançamento fixo/parcelado em cartão não passa por `cardBillingDate`; competência = data |
| `transaction.service.ts:58` `applyListFilters` | view padrão: `where.transactionDate = range` | listagem e resumo do mês por compra; `view=invoice` é a única saída |
| `transaction.service.ts:283-318` `exportRows` | herda `applyListFilters` (linha 287) | **exportação CSV sai por data de compra** no padrão; só muda se o chamador pedir `view=invoice` |
| `transaction.service.ts:351-365` `stats` | totais do mês por `transactionDate` | painel de totais e burn rate por compra |
| `transaction.service.ts:320-341` `getAnalytics` | `orderBy: transactionDate`, sem filtro de período | retorno sem competência de fatura para o consumidor |

### Frontend (finwise-hub)

| Local | O que faz | Efeito |
|---|---|---|
| `pages/Transactions.tsx:72` `toDisplay` | `date: tx.transactionDate` | a lista de transações mostra e agrupa pela data da compra; `billingDate` vem da API (`hooks/useTransactions.ts:21`) mas não é exibido |
| `pages/Dashboard.tsx:497` | `formatDate(tx.transactionDate)` | últimas transações do painel por data de compra |
| `pages/ImportInbox.tsx:134` | `billingDate` calculado à mão no cliente (`refYear`/`refMonth` + 1 mês) | a competência da importação é decidida no front, não pelo ciclo do cartão |
| `components/onboarding/steps/TransactionStep.tsx:45` | `billingDate: transactionDate` | onboarding manda competência igual à data da compra |
| `pages/Transactions.tsx:646` | `<SelectItem value="invoice">Mês por fatura</SelectItem>` | a visão por fatura existe, mas é opt-in; o padrão continua por compra |

### Comportamento intencional (não é defeito — não mexer)

Listado para o passo 3 não "corrigir" sem necessidade:

- `lib/plan-usage.ts:42` `countTransactionsInMonth` — a cota do plano conta por `transactionDate` por decisão documentada no comentário das linhas 27-33 (conta o mês em que a pessoa lançou, não o mês da fatura).
- `accounts/account.service.ts:122` `balanceAdjustment` — `billingDate = date`, mas a linha é `excludedFromTotals: true` com `exclusionReason: 'balance_adjustment'`, então não entra em orçamento nem em fatura.
- `open-finance/open-finance.mappers.ts:107-110` — cartão conectado já usa `billForecastDate` do banco; recalcular pelo ciclo local sobrescreveria a informação do banco.
- `reconciliation/reconciliation.service.ts:155,350,366` — conciliação já usa `invoiceMonthWhere` e grava `billingDate` no mês da fatura com `billId`.
- `accounts/credit-card-overview.ts:69` — a fatura em aberto já é estimada por `billingDate`.

### Observação de escopo

`transaction.service.ts:515` e `:808` (create/update manual) já chamam `cardBillingDate`, e o hub parou de mandar `billingDate` na criação (`Transactions.recurring.test.tsx:135-145`). Ou seja: o lançamento manual de cartão já grava a competência certa; o que falta é a leitura/agregação e a importação.