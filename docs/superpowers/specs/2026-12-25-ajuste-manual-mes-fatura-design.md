# Ajuste manual do mês da fatura de uma transação

**Intenção.** O fechamento da fatura varia (feriado, por exemplo) e o mês calculado pode colocar uma compra na
fatura errada. A pessoa precisa mover aquela transação, pontualmente, para a app bater com a fatura na conciliação.

**Regra.** Transação de cartão de crédito aceita um mês de fatura informado pela pessoa. Ele grava
`billing_month` e marca `billing_month_locked_at`. Com a marca, nada automático muda o mês: sync e webhook do Open
Finance (inclusive linha excluída e recriada pelo banco), salvar o ciclo do cartão, backfill e edição de outros campos.
Voltar para "Automático" apaga a marca e recalcula pela regra normal. A data da compra não muda.

**Onde vale.** Tudo que já lê a competência (listas, totais, orçamentos, análise, alertas, CSV, chat, insights) e
também a conciliação e a visão por fatura, que hoje usam a fatura do banco ou o `billingDate`: com a marca, vale o
mês informado. O vencimento exibido passa a ser o calculado pelo mês e pelo ciclo, não o da fatura vinculada.

**Tela.** Na edição, campo "Mês da fatura" em transação de cartão de crédito, inclusive de conta conectada, com
"Automático" e os meses vizinhos (dois para cada lado).

**Fora do escopo.** Mover as parcelas seguintes junto; ajuste em lote; mudar o ciclo de um mês específico.

**Caminhos considerados.**
- A) Marca no `billing_month` existente (escolhido): todos os consumidores já leem a coluna; migration aditiva.
- B) Segunda coluna de mês lida com prioridade: obrigaria a mudar todas as consultas sem ganho.
- C) Gravar sem marca: o sync e o recálculo desfariam o ajuste.

**Decisões de quem implementa.** Contrato da API, onde guardar a marca na exclusão pelo banco e rótulos.
