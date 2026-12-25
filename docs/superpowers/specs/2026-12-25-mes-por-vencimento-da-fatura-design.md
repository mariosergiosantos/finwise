# Mês da transação de cartão = mês de vencimento da fatura

**Intenção.** Os números do app (e do assistente) precisam bater com a fatura do cartão como a pessoa a conhece:
pelo vencimento.

**Regra.** `billing_month` = dia 1 do mês em que a fatura **vence** (antes: fecha). Vale em toda busca, com ou sem
filtro de cartão: listas, resumos, análise, orçamentos, alertas, CSV, insights e chat (meses inteiros). Sem ciclo,
nulo (vale a data da compra). Intervalo parcial no chat, `view=purchase`, cota, assinaturas, transferências,
duplicidade e "Futuro" seguem pela data da compra.

**Tela.** Transações: "Vencimento da fatura" (padrão) e "Data da compra". O aviso do total do banco aparece na visão
padrão com um cartão e um mês, e aceita a soma só das compras (cashback fora do total do Itaú).

**Caminhos considerados.** A) gravar o mês do vencimento em `billing_month` (escolhido: todos os consumidores já o
leem, e o campo ainda não foi para produção). B) só trocar o padrão da tela Transações (análise e chat ficariam com
outro número).

**Histórico.** `npm run backfill:billing-month -- --apply`.
