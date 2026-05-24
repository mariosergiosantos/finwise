---
name: financial-domain-rules
description: Use ao alterar cálculos financeiros, analytics, orçamentos, categorias, valores de transações, resumos, estatísticas do dashboard, regra 50-30-20, investimentos, financiamentos ou comportamento de valores monetários/datas.
---

# Regras de Domínio Financeiro

Comportamentos financeiros devem ser explícitos quanto a unidades monetárias, janelas de data e semântica de categorias.

## Workflow

1. Identifique se os valores são armazenados em reais/Decimal ou convertidos para saída da API.
2. Confirme a semântica dos campos de data: data da transação, data de faturamento, data de início, data de fim, filtros de mês/ano.
3. Evite categorias hardcoded quando IDs de categoria ou tipos de regra podem representar a regra.
4. Limite queries de analytics por usuário e janela de data.
5. Teste casos extremos: valores zero, períodos vazios, receita vs despesa, fronteiras de mês, financiamento quitado, investimentos resgatados.

## Referências Obrigatórias

- Leia `.claude/skills/financial-domain-rules/money-and-dates.md` para comportamento de valores/datas.
- Leia `.claude/skills/financial-domain-rules/categories-budgets.md` para regras de categorias e orçamentos.
- Leia `.claude/skills/financial-domain-rules/analytics.md` para comportamento de query de analytics e resumos.
