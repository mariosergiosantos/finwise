# Transferências fora dos totais: detecção, motivo e guarda

Branch: `feat/transferencias-fora-dos-totais`. Serviço principal: `core-finance-service`; ajustes pequenos no `finwise-hub`.

## Intenção

Receber R$ 10 mil no Bradesco e passar o mesmo valor para o Itaú é **uma** receita de R$ 10 mil, não R$ 20 mil de receita e R$ 10 mil de gasto. Pagamento de fatura, transferência entre contas próprias e aplicação existem para não contar o mesmo dinheiro mais de uma vez nos totais, e o sistema já faz isso com a flag `Transaction.excludedFromTotals` (filtro `COUNTED_IN_TOTALS`, `src/lib/account-balance.ts`).

O problema não é o filtro faltar nas somas. Uma auditoria das ~40 consultas a transações mostrou que toda soma de receita e despesa já o usa; as que não usam são saldo de conta (precisa contar tudo, o dinheiro saiu mesmo), listagens, contagens, sync e categorização. O problema é a flag **não ser marcada** quando o banco não avisa. Nos dados reais do usuário principal (local), o que mais distorce são 20 lançamentos "PIX ENVIADO" para o próprio titular, R$ 72.871 de nov/25 a out/26, contados como despesa. Isso infla a média mensal de gastos (≈ R$ 43 mil) e, por tabela, os insights, a Análise e os orçamentos.

## Objetivos

1. Marcar sozinho, e sem erro, as transferências entre contas do usuário que tenham indício claro.
2. Sugerir (o usuário confirma) o que tem pista mas não certeza.
3. Registrar **por que** uma transação está fora dos totais.
4. Impedir que uma consulta nova que soma dinheiro esqueça o filtro.
5. Aplicar o mesmo critério ao histórico, uma vez, com lista prévia para aprovação.

## Não objetivos

- Marcar automaticamente PIX com o nome do titular (há falso positivo real: "Wellhub Mario Sergio A", academia).
- Aceitar diferença de valor no pareamento (tarifa de TED): só valor exato.
- Visão familiar: o pareamento é só entre contas do próprio usuário (`scope self`).
- Mexer em saldo de conta, no wealth-service ou em outros serviços (a auditoria não achou soma sem filtro fora do core).
- Classificar com IA.

## Anti-objetivo

Marcar errado uma despesa real como transferência: ela some dos totais sem o usuário perceber. Na prova com o histórico, o pareamento só por valor e data (≤ 2 dias, contas diferentes) deu 9 pares, e **3 eram coincidência** (compra no cartão de R$ 50 e R$ 40 contra PIX recebido de terceiros; boleto de R$ 1.070,16 contra PIX de outra pessoa). Por isso a regra abaixo é conservadora.

## Restrições

- Migrations aditivas (expand/contract); o rollback do CD reverte só a imagem. Coluna e tabela novas são anuláveis/opcionais.
- Texto livre vai a nenhum prompt de IA nesta tarefa; nada de dado pessoal novo em log.
- Tabela nova com dado do usuário entra no export e no purge LGPD do core (`/internal/users/:id/export`, `DELETE /internal/users/:id`).
- A palavra do usuário vence: o que ele marcou ou desmarcou à mão nunca é desfeito pela detecção.
- Textos de interface em pt-BR; Open Finance só define `excludedFromTotals` na criação (`open-finance.sync.service.ts`, `updateExisting`), e isso não muda.

## Abordagens consideradas

- **A. Só pareamento por valor e data**: simples, mas errou 3 de 9 no histórico real e não alcança os PIX cujo destino não está no app (onde está o dinheiro). Descartada.
- **B. Pareamento com travas + sugestão para o resto (escolhida pelo usuário)**: automático só com indício; o resto vai para confirmação. Mais código e uma tela pequena, mas sem marcar errado.
- **C. Tudo por sugestão**: seguro, mas dá trabalho de confirmar o que é óbvio (fatura paga, "Transferência enviada/recebida"). Descartada.
- Escolhida: **B**, o pareamento automático onde há indício e o PIX com nome do titular como sugestão.

## Regras de detecção (decididas)

Candidatos: transações `confirmed`, `excludedFromTotals = false`, sem `transferGroupId`, do mesmo usuário, `source` qualquer.

**Par:** saída (`expense`) e entrada (`income`) com `amount` idêntico, em **contas diferentes do usuário**, datas a até 2 dias, correspondência **1:1** (se uma saída casa com duas entradas, ou o inverso, nenhum vira automático; todas viram sugestão).

- A saída **nunca** é compra em conta `credit_card` (cartão só recebe pagamento de fatura, nunca transfere). Esses candidatos são descartados, nem viram sugestão.
- **Automático** (marca as duas pontas, `exclusionReason` e `transferGroupId` novos) quando há indício:
  - a entrada está numa conta `credit_card` e a saída tem descrição de pagamento de fatura (reaproveitar `CARD_PAYMENT_*` de `open-finance.mappers.ts`); ou
  - uma das descrições é "Transferência enviada/recebida" (o banco já diz que é transferência); ou
  - uma descrição traz o nome do titular **e** o padrão é de PIX/TED enviado (regra de nome abaixo); o nome sozinho, sem o par 1:1 de mesmo valor, é sempre só sugestão.
- **Sugestão** quando não há indício (ex.: duas contas correntes, sem texto que diga transferência).

**PIX para o próprio titular sem par** (destino fora do app): sempre **sugestão**, nunca automático. Só vale para descrições de PIX/TED enviado (`PIX ENVIADO - DES <nome>`, `Pix enviado para <nome>`), nunca qualquer menção ao nome. Compara o nome sem acento e em minúsculas, por palavras; casa quando o nome citado e o do titular compartilham o primeiro nome e ao menos 2 palavras na ordem (um é prefixo do outro: "Mario Sergio Almeida" casa com "Mario Sergio Almeida Santos").

**Nome do titular.** O `displayName` do perfil é apelido (no usuário principal, `mariosergio952`) e não serve. A fonte proposta é o titular informado pelo Open Finance em cada conta conectada (campo `owner`/identidade da Pluggy), guardado em `Account.holderName` (coluna nova, anulável), preenchido no sync. O construtor confirma primeiro, com a documentação da Pluggy e um sync real, que o campo vem preenchido. Se o nome estiver ausente, a detecção por nome simplesmente não roda (sem erro, sem falhar o sync), e o pareamento por "Transferência enviada/recebida" e por fatura segue funcionando. Nunca logar o nome.

## Motivo da exclusão

Enum nulo `ExclusionReason` em `Transaction.exclusionReason`: `bill_payment`, `own_transfer`, `investment`, `goal_contribution`, `manual`. Nulo = histórico não classificado (nada quebra). Preenchido por:
- detecção automática e confirmação de sugestão (`own_transfer`, `bill_payment`);
- `transferLeg` e aporte em meta (`own_transfer`, `goal_contribution`);
- heurística do Open Finance (`isExcludedFromTotals`) e conciliação de fatura (motivo correspondente);
- toggle manual do usuário (`manual`).
Backfill do motivo dos já marcados por padrão de descrição e `transferGroupId`/`goalContributionId`; o que não casar fica nulo.

O hub mostra o motivo numa etiqueta ao lado da flag ("Fora dos totais: pagamento de fatura" etc.).

## Sugestões

Tabela nova `transfer_suggestions` (userId, `kind` = `pair` | `self_pix`, `expenseId`, `incomeId` opcional, `status` = `pending` | `accepted` | `dismissed`, `reason` em texto curto, timestamps), índice por `userId, status` e unicidade por transação. `dismissed` persiste: não reaparece. Aceitar marca a(s) transação(ões) como as automáticas; recusar só grava `dismissed`. Se o usuário desmarcar à mão uma transação marcada automaticamente, grava `dismissed` para ela.

Hub, página de Transações: faixa "N possíveis transferências entre suas contas" abre um diálogo (usar o `FormDialog`/padrão existente) com cada caso (data, valor, contas, descrições) e Confirmar/Não é transferência. Endpoints novos sob `/transactions/transfer-suggestions` (listar, aceitar, recusar); aceitar/recusar mudam a transação, então invalidam as queries de totais (`transactions`, `summary`, `analytics`, dashboard).

## Quando roda

- **Após cada sync do Open Finance**, sobre as transações novas e as dos últimos 40 dias ainda sem flag (o crédito de fatura do cartão fica pendente por semanas).
- **Backfill único do histórico**: script em `core-finance-service/scripts/` com `--dry-run` por padrão (imprime a tabela de pares automáticos, sugestões e descartados, no formato já mostrado ao usuário), `--user <id>` e `--apply` explícito. `--apply` grava só os automáticos e cria as sugestões, e escreve num arquivo os ids alterados para desfazer. **Nada é gravado sem o usuário aprovar a lista do dry-run.**

## Guarda contra filtro esquecido

Teste Jest (`totals-filter-guard.test.ts`) que varre `src/**/*.ts` (sem testes) por `prisma.transaction.(aggregate|groupBy|findMany)` que somam dinheiro e falha se a consulta não tiver `COUNTED_IN_TOTALS`/`excludedFromTotals` nem a anotação explícita `// totals-filter: nao-se-aplica (<motivo>)` (saldo, listagem, sync, categorização). Anotar as ~25 consultas existentes que legitimamente não filtram. O construtor define a heurística de "soma dinheiro" e documenta o limite dela.

## Critérios de pronto

- Teste unitário de cada regra, com os 3 falsos positivos reais como casos negativos, e o 1:1 ambíguo virando sugestão.
- Dry-run no banco local reproduz: 6 automáticos (5 faturas XP + XP→XP), os 3 coincidentes fora ou como sugestão, e os 20 PIX do titular como sugestão (o "Wellhub" fora).
- `npm run test:coverage` ≥ 90% no core e no hub; `check-affected` verde.
- Containers do core e do hub reconstruídos; conferido no navegador.

## Decisões de fechamento (calls do desenho)

- **Sem `transferGroupId` nas detectadas.** Hoje apagar uma ponta com `transferGroupId` apaga o grupo todo e editar fica travado (`transaction.service.ts`, `transferLocked`), o que seria errado para espelho do banco. A detecção grava `exclusionReason` e uma coluna nova anulável `pairedTransactionId` (só rastreio, sem cascata). Motivo: entrada em cartão + descrição de fatura = `bill_payment`; o resto = `own_transfer`; PIX do titular sem par = `own_transfer`, sem par.
- **Sugestão por par candidato.** Unicidade em (`expenseId`, `incomeId`), com `incomeId` nulo no `self_pix`. Um caso ambíguo gera uma linha por candidato; o diálogo agrupa por saída e deixa escolher a contraparte. Aceitar uma recusa as demais.
- **A palavra do usuário.** Desmarcar à mão uma transação marcada pela detecção desmarca as duas pontas (se pareadas), limpa `pairedTransactionId` e grava `dismissed` para elas. Linhas históricas sem flag e sem registro continuam candidatas (não há como saber que o usuário já disse não).
- **Quando roda:** após cada sync do Open Finance, após importação de arquivo e no backfill. Não roda a cada transação manual criada (para isso existe "Transferir").
- **Hub:** a faixa só aparece em visão própria (escondida em família/membro) e não tem trava de plano. A lista de queries a invalidar é definida pelo construtor, a partir das query keys que consomem totais.
- **Guarda:** heurística conservadora, limite documentado no próprio teste; o "~25" é estimativa.

## Deixado ao construtor

Nome exato das colunas e do enum, formato do arquivo de desfazer, tamanho da janela (hoje 40 dias, ver `transfer-detection.constants.ts`), como obter o nome do titular, e a heurística do teste de guarda.
