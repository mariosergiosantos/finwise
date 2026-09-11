---
description: Revisao de dominio financeiro. Execute ao alterar analytics, orcamentos ou logica monetaria.
allowed-tools: Read, Glob, Grep
---

Revise a logica financeira:

- Os calculos de periodo usam inicio e fim de mes corretos?
- Os dados sao escopados por `userId` e `categoryId`?
- A regra 50-30-20 usa os tipos corretos (ESSENTIAL, LIFESTYLE, FINANCIAL_GOALS)?
- Orcamentos mensais garantem unicidade (userId, categoryId, month, year)?
- Periodos sem dados retornam zeros, nao erros?
- Ha tratamento de divisao por zero (renda total igual a zero)?
- Categorias hierarquicas: o calculo considera parentId corretamente?
- Existem testes com dados de borda (periodo vazio, categoria sem orcamento, renda zero)?
