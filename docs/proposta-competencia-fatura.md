# Proposta técnica: competência de fatura (billing month)

Passo 3 do plano. Somente leitura + este documento; nenhum arquivo de código foi alterado.
Base: `docs/diagnostico-competencia-fatura.md` (passos 1 e 2).

## 1. Como funciona hoje

Resumo (detalhes com arquivo:linha no diagnóstico):

- **Schema já tem tudo.** `accounts.closing_day`/`due_day` (ciclo do cartão manual), `transactions.billing_date` (competência), `transactions.bill_id` + `credit_card_bills` (fatura do banco). Não falta coluna nenhuma.
- **A regra existe e está testada.** `card-cycle.ts` `invoiceDueDate(purchaseDate, closingDay, dueDay)` decide a qual fatura a compra pertence. `transaction.service.ts` `cardBillingDate` (478-487) a chama na criação (515) e na edição (808) de lançamento manual.
- **Cartão conectado já usa o banco.** `open-finance.mappers.ts` `resolveBillingDate` (107-110) usa `billForecastDate`; a conciliação (`reconciliation.service.ts` 155, 350, 366) grava `billingDate` no mês da fatura com `billId`.
- **O buraco é a leitura.** `applyListFilters` (58) usa `transactionDate` no padrão; `getBudgetVariance` e cia em `analytics.service.ts` (211, 247, 280, 320, 329, 68, 124), `budget-alert.service.ts` (27, 45, 62, 103), `exportRows` (283-318, herda 58), `stats` (362), importação (1046), recorrente (311) e a exibição no hub (`Transactions.tsx:72`, `Dashboard.tsx:497`) agrupam por data de compra.

Conclusão: o bug relatado (compra 29/11 no orçamento de novembro) **não é regra ausente, é consumidor errado**. A proposta abaixo reaproveita o que existe.

## 2. Arquitetura recomendada

### 2.1 Schema: nenhuma alteração

Reaproveitar `closing_day`, `due_day`, `billing_date`, `bill_id`. Nenhum campo novo, nenhuma migration de schema.

Motivos:
- `closing_day`/`due_day` já alimentam `invoiceDueDate`, já testado (`card-cycle.test.ts`, 6 casos, todos passando nesta verificação).
- `billing_date` já é o campo de competência e já tem índice (`@@index([userId, billingDate(sort: Desc)])`, schema 416).
- `bill_id` já resolve o cartão conectado, que **não** deve ser recalculado.

### 2.2 Regra de cálculo (a mesma de hoje, aplicada em todo lugar)

Fonte única: `invoiceDueDate` em `core-finance-service/src/modules/accounts/card-cycle.ts`.

1. **Compra até o dia de fechamento (inclusive)** → fatura que fecha neste mês.
2. **Compra no dia seguinte ao fechamento ou depois** → fatura do mês seguinte.
3. **Parcelas**: cada parcela é uma compra com data própria; `resolveImportedInstallment` já distribui e o chamador já traz `billingDate` por parcela (`transaction.service.ts` 574, 672). Não recalcular por cima.
4. **Estorno/reembolso**: segue a mesma fatura da compra original (mesma conta, mesmo mês de competência). Não há regra confirmada no código hoje — ver passo 4.
5. **Dia que o mês não tem** (31 em fevereiro, 30 em abril com fechamento 31): vale o último dia do mês (`daysInMonth`, card-cycle 1-2, aplicado em 28 e 32).
6. **Cartão sem `closing_day`/`due_day`** ou **conta que não é cartão**: `billingDate = transactionDate` (comportamento atual de `cardBillingDate`, que devolve `undefined` nesses casos).

### 2.3 O que "mês da fatura" significa (decisão a registrar)

`invoiceDueDate` devolve a **data de vencimento**. Hoje `billingDate` guarda essa data, e `invoiceMonthWhere` (invoice-month.ts 40-42) filtra por `bill.dueDate` para transações com fatura e por `billingDate` para as demais. Para manter os dois lados coerentes, a proposta é:

- `billingDate` continua sendo a **data de vencimento da fatura** (não o dia 1º do mês de fechamento);
- o "mês da fatura" exibido ao usuário é o **mês do vencimento**, que é o mês em que se paga;
- consequência a aceitar conscientemente: quando `dueDay < closingDay` (ex.: fecha 25, vence 5), a compra do dia 26/11 cai na fatura que vence 05/01 e portanto aparece em **janeiro**, não em dezembro. Isso já é o comportamento de hoje e está coberto por `card-cycle.test.ts:18`.

Se o produto preferir "mês de fechamento" como competência, a mudança é trocar o retorno de `invoiceDueDate` por um par `(referenceMonth, dueDate)` — decisão registrada no passo 4.

### 2.4 Impacto na visualização

Separar os dois conceitos na interface, em vez de escolher um:

- **Coluna "Data"** = `transactionDate` (quando comprou). Já existe e é o que o usuário espera ver na lista.
- **Coluna/etiqueta "Fatura"** = mês de `billingDate`, mostrada só quando difere da data da compra (ex.: `29/11 · fatura dez`).
- **Agregações por mês** (orçamento, análise, resumo, alertas) passam a usar `billingDate`/fatura.
- **Filtro de período** ganha a visão explícita que já existe no backend: "mês por fatura" (`view=invoice`, `Transactions.tsx:646`) como padrão para contas de cartão, mantendo "mês por compra" como alternativa.
- Nunca somar as duas coisas: uma compra entra **uma vez**, na fatura.

## 3. Tabela de exemplos

Validada contra `core-finance-service/src/modules/accounts/card-cycle.test.ts` (executado nesta verificação: 6/6 passando). A coluna "Fatura" é o mês da data de vencimento devolvida por `invoiceDueDate`.

| # | Compra | Fechamento | Vencimento | `invoiceDueDate` | Fatura (mês) | Caso | Teste |
|---|---|---|---|---|---|---|---|
| 1 | 2026-11-05 | 10 | 17 | 2026-11-17 | novembro | antes do fechamento | `card-cycle.test.ts:7` |
| 2 | 2026-11-10 | 10 | 17 | 2026-11-17 | novembro | **no** dia do fechamento (entra) | `:8` |
| 3 | 2026-11-11 | 10 | 17 | 2026-12-17 | **dezembro** | dia seguinte ao fechamento | `:12` |
| 4 | 2026-11-20 | 25 | 5 | 2026-12-05 | dezembro | vencimento antes do fechamento | `:17` |
| 5 | 2026-11-26 | 25 | 5 | 2027-01-05 | **janeiro/27** | após o fechamento com vencimento no mês anterior | `:18` |
| 6 | 2026-12-20 | 10 | 17 | 2027-01-17 | **janeiro/27** | virada de ano | `:22` |
| 7 | 2026-02-01 | 28 | 31 | 2026-02-28 | fevereiro | vencimento 31 em mês curto (2026) | `:26` |
| 8 | 2028-02-01 | 28 | 31 | 2028-02-29 | fevereiro | vencimento 31 em fevereiro bissexto | `:27` |
| 9 | 2026-04-30 | 31 | 10 | 2026-05-10 | maio | fechamento 31 em abril (30 dias) | `:31` |

O caso do relatório (compra 29/11, fatura já fechada) é o padrão da linha 3: com fechamento dia 10, a compra cai na fatura de dezembro.

## 4. Plano de implementação passo a passo

### Fase A — backend: leitura por competência

1. Extrair de `invoice-month.ts` um helper único de "período por competência" que já trate os dois casos (`bill.dueDate` ou `billingDate`), reaproveitando `invoiceMonthWhere`.
2. Trocar `applyListFilters` (`transaction.service.ts:58`) para usar competência quando a conta do filtro for cartão; manter `transactionDate` como opção explícita.
3. `analytics.service.ts`: substituir `transactionDate: { gte, lte }` por competência nas linhas 211, 247, 280, 320, 329 (e 68 se a regra 50/30/20 for por fatura — confirmar no passo 4).
4. `budget-alert.service.ts`: passar a receber a competência (`billingDate`) em `ExpenseInput` (linhas 6-11) e usá-la em 27, 45, 62 e 103; ajustar as chamadas em `transaction.service.ts` 517-522, 686, 780 e `recurring.service.ts` 283-288.
5. `stats` (362) e `getAnalytics` (320-341): mesma troca.
6. `exportRows` (283-318): herda a correção do item 2; incluir `billingDate` na saída do CSV (já vem no `select`, linha 301).

### Fase B — backend: gravação

7. Importação (`transaction.service.ts:1046`): gravar `billingDate` calculado pelo ciclo da conta quando for cartão manual com `closing_day`; senão manter `transactionDate`.
8. Recorrente (`recurring.service.ts:311`): mesma regra, via `cardBillingDate`.
9. Estorno: vincular à fatura da compra original (aguardar confirmação do passo 4).

### Fase C — frontend

10. `Transactions.tsx:72`: manter `date` = `transactionDate` e adicionar o mês da fatura como etiqueta quando diferente.
11. `Dashboard.tsx:497`: idem.
12. `ImportInbox.tsx:134`: parar de calcular `billingDate` no cliente; deixar o servidor decidir (item 7).
13. `TransactionStep.tsx:45`: não mandar `billingDate` (o servidor já calcula — mesmo padrão do teste `Transactions.recurring.test.tsx:135-145`).
14. Deixar "mês por fatura" como padrão na tela de transações para contas de cartão.

### Fase D — migração/backfill dos registros existentes

15. Script novo seguindo o padrão de `core-finance-service/scripts/backfill-installments.ts` (que já existe e é idempotente por construção).
16. Critério de seleção: `source = 'manual'`, conta `credit_card` com `closing_day` e `due_day` preenchidos, `bill_id IS NULL`, e `billing_date = transaction_date` (ou seja, linha que nunca teve competência calculada).
17. Atualizar apenas `billing_date`; **não** criar, apagar ou mesclar linhas — isso elimina o risco de duplicidade.
18. Rodar em lotes com `--dry-run` primeiro, imprimindo antes/depois (mesmo formato de `installment-backfill.ts:124`).
19. Cartões conectados (`source = 'open_finance'`) ficam fora: já têm `billForecastDate`/`bill_id`.
20. Transações antigas sem `closing_day` configurado mantêm `transactionDate` como competência (decisão do passo 4).
21. Verificação pós-migração: contagem por mês antes/depois e conferência de que o total geral não mudou (a migração só move entre meses).

### Ordem de risco

Fase A é a que resolve o sintoma relatado. Fase D é a única que escreve em dados existentes e deve ir por último, com dry-run e backup.

## 5. Ambiguidades e riscos

Cada item diz o que precisa ser confirmado antes de qualquer implementação. Nada aqui foi decidido nesta etapa.

### (a) Competência = vencimento ou mês de fechamento? — bloqueia a Fase A

`invoiceDueDate` (`card-cycle.ts:23-33`) devolve **uma data: o vencimento**. `billingDate` guarda essa data e `invoiceMonthWhere` (`invoice-month.ts:40-42`) filtra por `bill.dueDate`. Não existe campo de mês de referência no schema.

Exemplo prático — compra **26/11**, fechamento dia **25**, vencimento dia **5**:

| Alternativa | O que `billingDate` guarda | Mês em que a compra aparece | Cobertura de teste |
|---|---|---|---|
| **A1. Vencimento (comportamento de hoje)** | `2027-01-05` | **janeiro/2027** | `card-cycle.test.ts:18` |
| **A2. Par `(referenceMonth, dueDate)`** | referência `2026-11` + vencimento `2026-12-05` | **novembro/2026** (mês de fechamento) | não existe; exigiria teste novo |

Efeito prático: na A1 a compra do dia 26/11 some de novembro e de dezembro e só aparece em janeiro — o usuário que fecha a fatura em dezembro não a vê. Na A2 ela aparece no mês em que a fatura fecha, que é o que a maioria espera, mas o pagamento acontece em janeiro.

O que muda em cada alternativa:
- **A1**: nenhum código novo; só trocar os consumidores (Fase A). Risco: o usuário vê a compra "atrasada" quando `dueDay < closingDay`.
- **A2**: `invoiceDueDate` passa a retornar par; `billingDate` sozinho não dá conta — precisaria de coluna nova de mês de referência **ou** de gravar `billingDate` como dia 1º do mês de fechamento e manter o vencimento em `credit_card_bills.dueDate`. Isso contradiz a seção 2.1 ("nenhum schema novo") e muda `invoiceMonthWhere`, `invoiceFigures` (`transaction.service.ts:448-471`) e a conciliação.

**Confirmar antes:** qual das duas o produto quer, e se `dueDay < closingDay` é caso real na base dos usuários.

### (b) Cartões conectados (Open Finance) não devem ser recalculados

`open-finance.mappers.ts:107-110` já usa `billForecastDate` do banco e a sincronização grava `bill_id` (`open-finance.sync.service.ts:263-271, 369`). Recalcular pelo ciclo local sobrescreveria a informação do banco e quebraria a conciliação, que compara com `credit_card_bills.totalAmount`.

**Confirmar antes:** que a Fase A filtra por `source`/`bill_id` e não aplica `cardBillingDate` a conta conectada; e o que fazer quando o banco **não** manda `billForecastDate` (hoje cai em `transactionDate`, linha 109) — recalcular nesse caso ou deixar como está.

### (c) Estornos e reembolsos sem regra confirmada

A seção 2.2 item 4 afirma "estorno segue a mesma fatura da compra original", mas **não há código que implemente isso hoje**. Não existe campo de estorno no schema (`Transaction` não tem relação com a transação original; `pairedTransactionId` é só para transferência entre contas próprias, schema 392-393).

**Confirmar antes:** se estorno entra na fatura da compra original (retroativo) ou na fatura do mês em que o crédito caiu (corrente); e como identificar um estorno (só pela descrição, hoje). Sem isso, a Fase B item 9 não pode ser implementada.

### (d) Backfill de transações antigas sem `closing_day`

O critério da Fase D (item 16) exige `closing_day` e `due_day` preenchidos. Transação antiga em cartão **sem** ciclo configurado fica com `billing_date = transaction_date` para sempre, e vai continuar caindo no mês da compra nos agregados — ou seja, o bug relatado continua existindo para essas linhas.

**Confirmar antes:** se o produto aceita essa inconsistência ou se quer pedir ao usuário que configure o ciclo dos cartões antigos; e se há cartão manual com `closing_day` preenchido mas `due_day` nulo (hoje `cardBillingDate:485` devolve `undefined` quando falta qualquer um dos dois).

### (e) Risco de duplicidade na migração

O backfill só atualiza `billing_date`, o que por si não cria linha. Os riscos reais são outros:

- **Rodar duas vezes com critério diferente**: o filtro `billing_date = transaction_date` (item 16) deixa de identificar a linha depois que ela foi migrada, então rodar de novo é inofensivo — mas se o critério for ampliado (ex.: incluir cartão conectado), rodar duas vezes passa a ser destrutivo.
- **Conflito com a sincronização**: uma linha migrada pode ser atualizada pelo Open Finance no mesmo período.
- **Conflito com a conciliação**: `reconciliation.service.ts:350` grava `billingDate` como dia 1º do mês da fatura; se o backfill rodar depois, ele pode sobrescrever esse valor para a data de vencimento (ou vice-versa), dependendo da ordem.

**Confirmar antes:** ordem de execução entre backfill e sincronização/conciliação; e se existe backup disponível antes de escrever em `billing_date`.

### Riscos menores já cobertos

- A cota do plano (`lib/plan-usage.ts:42`) conta por `transactionDate` por decisão documentada (linhas 27-33). Se a Fase A mudar o conceito de "mês" nas telas, o número da cota e o número do painel podem divergir — decidir se isso é aceitável ou se a cota também muda.
- `ImportInbox.tsx:134` calcula `billingDate` no cliente; se a Fase B mudar a regra no servidor, o front precisa parar de mandar o valor (item 13 da Fase C), senão o valor do cliente continua vencendo pela precedência de `transaction.service.ts:515`.