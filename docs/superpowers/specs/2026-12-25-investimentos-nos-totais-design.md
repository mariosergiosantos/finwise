# Investimentos nos totais

## Intenção

Dinheiro aplicado saiu da conta e dividendo recebido é receita. A pessoa quer ver nas análises o que de fato aconteceu
no extrato, mesmo que o mesmo dinheiro apareça de novo quando é resgatado.

## Regras

- Aplicação: saída, `Financeiro > Investimentos` (fatia "Futuro").
- Resgate: receita, `Receitas > Resgate de investimento`.
- Dividendo, JCP e rendimento: receita, `Receitas > Dividendos/Rendimentos`. Imposto retido: `Outros > Encargos/Impostos`.
- Aporte e resgate de posição numa conta comum contam; na conta `investment` não (a transferência já contou).
- Continuam fora: aplicação e resgate automáticos do saldo (Invest Fácil; o rendimento conta), transferência própria, pagamento de fatura, ajuste de saldo, aporte em meta, exclusão manual.

## Abordagens

1. Deixar de excluir na origem e corrigir o histórico com um script (escolhida): um critério só em todas as telas.
2. Mudar só o filtro das somas: não toca nos dados, mas perde os lançamentos antigos fora dos totais sem motivo.

Para o resgate foram consideradas: valor líquido, receita cheia (escolhida pela transparência do extrato) e ignorar.

## Fora do escopo

Aplicar o histórico na Acer.
