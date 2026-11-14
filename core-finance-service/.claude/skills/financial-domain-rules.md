---
name: financial-domain-rules
description: Use ao alterar calculos financeiros, analytics, orcamentos, categorias, regra 50-30-20 ou logica monetaria neste microservico.
---

# Regras de Dominio Financeiro

Calculos financeiros devem ser precisos e consistentes com as regras de negocio.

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
- Regra 50-30-20: ESSENTIAL <=50%, LIFESTYLE <=30%, FINANCIAL_GOALS >=20% da renda.
- Orcamento mensal: uma linha por (userId, categoryId, month, year), tratada como versao que vale do mes dela em diante ate existir outra mais nova; `active = false` encerra a partir daquele mes. Escolha a versao antes de aplicar a visibilidade familiar.
- Transferencia entre contas: duas transacoes com o mesmo `transferGroupId`, fora dos totais (`COUNTED_IN_TOTALS`); excluir uma exclui a outra.
- Lancamentos fixos/parcelados: gerados por `RecurringService` (nunca no futuro); cada ocorrencia reivindica a regra por indice esperado.
- Analytics escopado por userId e periodo (month/year ou startDate/endDate).
- Divisao por zero: trate quando renda total for zero (retorne 0% para todos os buckets).
- Categorias hierarquicas: respeite parentId ao calcular totais por categoria pai.
