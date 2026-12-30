---
name: finance-domain-rules
description: Use ao alterar cálculos financeiros, analytics, orçamentos, metas, transferências, parcelas, fatura do cartão, plano de divisão da renda (50-30-20) ou patrimônio (investimentos e financiamentos) no core-finance-service.
---

# Regras de domínio financeiro

Cálculos de dinheiro precisam ser exatos e iguais em todas as telas. Primeiro vêm as regras do
core-finance-service; as de patrimônio (`src/modules/investments/` e `financings/`) estão no fim.

## Workflow

1. Identifique o calculo ou regra de negocio afetada.
2. Verifique periodos de data: use inicio e fim do mes corretos.
3. Verifique escopo por `userId` e `categoryId`.
4. Para analytics: verifique regra 50-30-20 com tipos `ESSENTIAL`, `LIFESTYLE`, `FINANCIAL_GOALS`.
5. Para orcamentos: cada linha e uma VERSAO; leia sempre a vigente via `effective-budgets.ts`, nunca `where { month, year }` exato.
6. Trate periodos sem dados (retorne zeros, nao errors).
7. Adicione testes com dados de borda.

## Regras Locais

- Valores monetarios em centavos (integer) ou decimal(15,2) para evitar floating-point.
- Plano de divisao da renda (antiga regra 50-30-20): tres fatias, Essencial (`ESSENTIAL`, teto), Estilo de vida (`LIFESTYLE`, teto) e Futuro (`FINANCIAL_GOALS`, piso), com os percentuais do usuario em `user_income_plans` (sem linha = 50-30-20; soma sempre 100). Na visao familiar vale o plano de quem olha.
- Futuro = despesas em categorias `FINANCIAL_GOALS` + aportes em metas (`goal_contributions.contributed_at` no mes) + liquido das transferencias para contas `investment` sem `goalContributionId` nem `investmentMovementId` (ver `src/modules/analytics/future-contributions.ts`, o unico lugar que le de proposito pontas fora dos totais). Posicoes de patrimonio nao entram (nao tem historico de aportes).
- Investimento CONTA nos totais: aplicacao e saida (`Financeiro > Investimentos`, fatia Futuro), resgate e receita
  (`Receitas > Resgate de investimento`), dividendo e rendimento sao receita (`Receitas > Dividendos/Rendimentos`).
  Vale para o banco (categoria `03` da Pluggy) e para a ponta de aporte/resgate numa conta comum. Fora continuam
  transferencia propria, pagamento de fatura, ajuste de saldo, aporte em meta, exclusao manual e a ponta na conta
  `investment` (a transferencia ja contou). Excecao: a aplicacao automatica do saldo (Invest Facil: a ida e a volta,
  nao o rendimento) fica fora, porque o dinheiro continua disponivel. Historico: `npm run backfill:investments` (simulacao, `--apply`, `--undo`).
- Despesa cuja categoria e subcategoria nao tem `ruleType` fica "sem tipo" (`unclassified`), nunca cai calada em Estilo de vida.
- Orcamento mensal: uma linha por (userId, categoryId, month, year), tratada como versao que vale do mes dela em diante ate existir outra mais nova; `active = false` encerra a partir daquele mes. Escolha a versao antes de aplicar a visibilidade familiar.
- Mes de um lancamento (competencia) = `billingMonth`; quando nulo, `transactionDate`. Vale para lista, resumo,
  exportacao, estatisticas, analytics, orcamentos, alertas, chat e insights. Filtre e agrupe so por
  `src/lib/competence-month.ts` (`competenceWhere`, `andCompetence`, `competenceMonthOf`): meses inteiros e combinados
  por AND, sem sobrescrever o `OR` do escopo familiar. `transactionDate` continua sendo a data da compra ou da parcela.
- `billingMonth` = dia 1 do mes em que a fatura VENCE (ciclo 25/5: compra em 29/11 -> `billingMonth` 2027-01-01,
  vencimento 2027-01-05). Decisao do usuario em 2026-12-25: e o mes que bate com a fatura do cartao. Compra antes do dia de fechamento fica no mes; no dia ou depois,
  no seguinte; dia que o mes nao tem vale o ultimo. Parcela N = mes da primeira + (N - 1). Estorno segue a mesma regra
  pela data dele.
- `purchaseDate` = dia da compra original quando difere de `transactionDate` (parcela cobrada meses depois); nulo = vale
  `transactionDate`. So exibicao: a lista mostra `purchaseDate ?? transactionDate`; filtros, totais e ordenacao nao o usam.
  Gravam: sync do Open Finance, importacao de fatura, conciliacao e parcelado manual. Historico: `npm run backfill:purchase-date`.
- Regra pura em `src/modules/accounts/card-cycle.ts`, gravacao em `card-billing.ts` (espelho para rotulo e previa em
  `finwise-hub/src/lib/billing-month.ts`: mantenha iguais). Prioridade das fontes: sem ciclo -> nulo; fatura
  vinculada; `billingDate` informado (fora do Open Finance, diferente do dia da compra e nao anterior ao mes dela);
  data da compra. `billForecastDate` do banco nao e confiavel e nao define `billingMonth`.
- Status no Open Finance: linha `pending` com `billId` ou de fatura já fechada (`billingMonth` anterior ao da fatura
  aberta) vira `confirmed` (`confirmClosedInvoices`, no sync e no webhook), mesmo que o banco diga `PENDING`. O sync
  incremental relê as pendentes antigas pelo id. Lançamento manual ou importado não muda.
- Ciclo = `closingDay`/`dueDay` da conta `credit_card`, inclusive conectada (o informado vale sobre `closeDate`/
  `dueDate` do banco, campo a campo; o sync nunca escreve esses campos). Salvar o ciclo recalcula o historico do
  cartao no mesmo `$transaction`; o historico tambem tem `npm run backfill:billing-month` (simulacao, `--apply`,
  `--undo`). Sem ciclo nada muda: vale a data da compra.
- Caminho novo que grave ou mova transacao de cartao resolve `billingDate` e `billingMonth` por `cardBilling` /
  `installmentBilling`.
- Mes ajustado a mao (`billingMonthLockedAt`): `PUT /transactions/:id` com `billingMonth: "AAAA-MM"` (so cartao,
  inclusive conectado; `null` volta ao automatico; trocar a conta apaga). Escritor automatico de `billingMonth` (sync,
  tombstone, recalculo, backfill, caminho novo) PRECISA preservar a linha marcada. Leitor que usa a fatura do banco ou
  o `billingDate` como mes da fatura usa `invoiceMonthWhere` / `statementDate` (`transactions/invoice-month.ts`). O
  ajuste nao sobrescreve o `billingDate`: e o que permite voltar ao automatico.
- Chat: o criterio de mes e decidido uma vez por consulta, pelo periodo pedido. Meses inteiros (inclui "mes atual") ->
  competencia; intervalo parcial -> `transactionDate`. O periodo anterior da comparacao segue o criterio do atual.
- Seguem de proposito por `transactionDate`: cota de transacoes do plano (`plan-usage.ts`), assinaturas
  (`analytics.service.ts`), Futuro (`future-contributions.ts`), valor derivado de metas, duplicidade na importacao,
  deteccao de transferencias, `GET /transactions/analytics` (sem filtro de mes) e `view=purchase`.
- Lista, resumo e exportacao de transacoes tem `view`: `reference` (padrao, competencia), `purchase` (data da compra) e
  `invoice` (fatura vinculada; o hub nao oferece mais, a padrao ja e por vencimento). Total e aviso do banco valem tambem na visao padrao com um cartao e um mes, sem outros filtros, e o banco fecha com o liquido ou so com as compras. Na visao "por fatura" (`view=invoice`) o mes e o da fatura que o banco vinculou (`bill.dueDate`; sem fatura, `billingDate`). O resumo devolve `invoiceTotal` (despesas menos creditos) e, com cartao e mes escolhidos, `invoiceBankTotal`/`invoiceDifference` (o banco nem sempre manda todas as linhas, como parcelas de compras antigas; a tela mostra um aviso temporario). Pagamento da fatura (inclusive "Pagamento via conta"/"PAGAMENTO COM SALDO") fica fora dos totais (`isExcludedFromTotals`).
- Transferencia entre contas: duas transacoes com o mesmo `transferGroupId`, fora dos totais (`COUNTED_IN_TOTALS`); excluir uma exclui a outra.
- Estorno e devolucao de Pix: abatem o lancamento original, no mes e na categoria dele. Toda soma de receita ou despesa usa `netAmount` (le `offsetAmount` junto de `amount`; a guarda `totals-filter-guard.test.ts` cobra). `offset_amount` e escrito so por trigger, a partir de `transaction_refunds`. Ponta de aporte ou resgate de posicao conta nos totais, mas nao aceita vinculo. Saldo, fatura e conciliacao ficam no valor cheio. Ver `src/modules/refunds/`.
- Previsao de caixa: cada compromisso entra uma vez (fixo vence detectado, que vence financiamento) e o que esta na lista sai do gasto medio. Fatura usa o valor cheio e o `billingMonth`; a media usa o liquido e deixa de fora aplicacao e resgate de investimento. Ver `src/modules/cash-forecast/`.
- Deteccao de transferencias apos importacao (`POST /transactions/bulk`): roda depois de gravar, fora do `$transaction`, so para pares com uma ponta nas linhas recem-gravadas (`DetectOptions.transactionIds`); a janela vai ate a data mais antiga do lote (minimo 40, teto 400 dias). Sync e webhook do Open Finance seguem com os ultimos 40 dias sem filtro de ids; a primeira carga de um banco olha o historico inteiro.
- Ponta unica: quando o banco (ou a pessoa) ja tirou so um lado dos totais, a deteccao usa esse lado como referencia e marca apenas o que ainda conta (`anchoredPairs`, `EXCLUDED_LEG`). A referencia nunca e alterada nem recebe `pairedTransactionId` (o ponteiro e de mao unica); a que ja tem par, tambem excluido, nao puxa uma terceira linha. A linha a marcar precisa, ela mesma, parecer transferencia (`looksLikeOwnTransfer`) ou ser pagamento de fatura confirmado pelo cartao: a referencia costuma estar sem par porque o outro banco nao esta no app, e uma compra ou salario de mesmo valor nao pode sumir dos totais. Boleto nunca casa com Pix/TED/transferencia e nome de outra pessoa nunca casa. Todo caminho novo que apague transacao chama `releasePartners` antes, mesmo que a linha nao tenha `pairedTransactionId`.
- Lancamentos fixos/parcelados: gerados por `RecurringService` (nunca no futuro); cada ocorrencia reivindica a regra por indice esperado. Ao criar a regra, as ocorrencias que saem na hora contam na cota mensal do plano (`occurrenceMonthsOnCreate` + `countTransactionsInMonth`, 402 se algum mes estourar, nada e gravado); as geradas depois pelo job nao sao barradas (compromissos ja assumidos).
- Analytics escopado por userId e periodo (month/year ou startDate/endDate).
- Divisao por zero: trate quando renda total for zero (retorne 0% para todos os buckets).
- Categorias hierarquicas: respeite parentId ao calcular totais por categoria pai.

## Aporte em meta que move dinheiro

- `POST /goals/:id/contributions` com `fromAccountId` cria o aporte e as transações no **mesmo
  `$transaction`** (id do aporte gerado antes, para as pontas apontarem para ele).
- Meta com conta vinculada: duas pontas (saída na origem, entrada na conta da meta), como a
  transferência. Meta sem conta: só a saída, que é dinheiro separado, não gasto.
- As pontas são montadas por `transferLeg` (`src/modules/transactions/transfer-legs.ts`), o mesmo helper da
  transferência: `excludedFromTotals: true`, `transferGroupId` e `goalContributionId`. O
  `transferGroupId` é o que as tira do limite de transações do plano (`countMonthlyTransactions`) e da
  edição (409).
- Conta conectada por Open Finance nunca é origem nem destino (o saldo vem do banco, um lançamento
  manual duplicaria na sincronização); a mesma conta nos dois lados é 400.
- Conta `investment` não é origem do aporte (400): o caixa da corretora já entrou no "Futuro" quando o dinheiro foi
  transferido para ela (consulta das transferências em `future-contributions.ts`), e o aporte da meta entra de novo em
  `goal_contributions`, dobrando. Como destino ela vale: a ponta de entrada leva `goalContributionId` e só conta uma vez.
  O aporte do investimento (`investment_movements`) é que pode sair do caixa, porque a ponta dele se anula.
- Lançamento manual em conta conectada (`source: 'open_finance'`) é 409 (TX-06): `POST /transactions`,
  `POST /transactions/bulk` (lote inteiro), `PUT /transactions/:id` ao TROCAR para conta conectada e
  `POST /transactions/recurring`. Um só helper, `assertAccountsAcceptManualEntries` em
  `src/lib/account-ownership.ts`; caminho novo que grave transação a pedido da pessoa chama o helper.
  Não passam por ele (gravam pelo prisma): sync do Open Finance, conciliação de fatura (`source: 'statement'`) e as
  pontas de transferência/aporte. O job de regras recorrentes que já existiam em conta conectada PAUSA a regra
  (`active: false`) em vez de gerar, e `setActive(true)` recusa (409) enquanto a conta for conectada. Editar categoria
  ou descrição de lançamento já existente continua permitido.
- Excluir o aporte (`deleteContribution`) ou qualquer ponta (`TransactionService.delete`) remove o
  aporte e todas as pontas. Excluir a meta mantém as pontas (`goal_contribution_id` vira NULL).
- Todo novo caminho que crie ou apague transações precisa respeitar esse vínculo.

## Patrimônio (core-finance-service)

- Dinheiro em `Decimal(15,2)`.
- Patrimônio líquido = soma dos investimentos ativos − soma do saldo devedor dos financiamentos ativos.
  No Dashboard e no histórico mensal (`src/modules/net-worth/`) entram também o saldo das contas e a dívida dos cartões.
- Histórico mensal: o mês corrente usa a mesma conta do Dashboard; mudou uma fórmula, mude a outra. O valor passado de
  investimento e financiamento só existe se foi gravado em `net_worth_snapshots`; sem gravação é `null`, nunca estimado.
- Status terminais (`redeemed`, `matured`, `paid_off`, `cancelled`) ficam fora do patrimônio ativo.
- Investimento manual fica atrelado a uma conta `investment` do core (`Investment.accountId`, com FK).
  A conta guarda só o caixa; o investido vem das posições (`byAccount`), então não há dupla contagem.
- Instituição: fonte única no core-finance (`src/modules/institutions/`); investimentos e financiamentos guardam
  `institutionId` (FK) e uma cópia do nome, atualizada na mesma transação do rename.
- Movimentos de investimento (`investment_movements`, `InvestmentMovementService`): aporte, resgate, rendimento e perda
  mexem em `amount` (aplicado) e `currentValue` da posição no mesmo `$transaction`; `costDelta`/`valueDelta` com sinal
  guardam o efeito para desfazer exato. Resgate tira o aplicado na proporção do valor atual (preço médio). Aporte e
  resgate com conta informada criam UMA ponta na conta escolhida (saída = aporte, entrada = resgate; `exclusionReason: investment`,
  conta nos totais com categoria (`excludedFromTotals` so na conta `investment`), `investmentMovementId`, `transferGroupId`): a outra metade é a própria posição, então
  nunca há uma segunda ponta. A conta pode ser comum ou `investment` (o caixa da corretora, WEA-03): transferir para a
  corretora e depois aportar a partir dela move o caixa para a posição, sem contar o dinheiro duas vezes no patrimônio
  (saldo das contas + valor das posições). Sem checagem de saldo, como nas contas comuns: o caixa pode ficar negativo (o
  hub avisa). Cartão e conta conectada não servem de origem/destino. O Futuro da Análise não lê essas pontas à parte: na conta comum elas entram pela categoria, e na conta
  `investment` o dinheiro já contou pela transferência. Criar a posição não mexe no caixa: para
  usar o caixa, crie a posição e faça o aporte pela conta. Excluir a ponta
  (`TransactionService.delete`) ou o movimento desfaz tudo; recusa (409) se a posição ficaria negativa. Posição
  `open_finance` nunca recebe movimento nem edição de valor. Conta arquivada não serve de origem/destino (400): o resumo
  a ignora. Excluir a posição inteira solta as pontas (`investmentMovementId` vira nulo, SetNull) em vez de apagá-las:
  a ponta na corretora fica como transferência (`transferGroupId`) e passa a abater o Futuro do mês.
- Financiamento: não há "pagar parcela" (o pagamento é uma transação na conta). `POST /financings/:id/balance` só
  corrige o saldo devedor e as parcelas pagas (saldo 0 quita; maior que 0 reabre). O `source` vai na resposta e o
  front esconde as ações dos itens do banco.
- Teste os casos de borda: investimento zerado, financiamento quitado, taxa zero, status terminal.

Enums de referência:

```text
InvestmentType:   fixed_income | variable_income | private_pension | funds | savings | crypto | others
InvestmentStatus: active | redeemed | matured
FinancingType:    real_estate | vehicle | personal | education | other
FinancingStatus:  active | paid_off | cancelled
```
