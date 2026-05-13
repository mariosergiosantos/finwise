---
description: Revisão de domínio financeiro — execute ao alterar analytics, orçamentos, investimentos ou lógica monetária.
allowed-tools: Read, Glob, Grep
---

Revise a lógica de domínio financeiro verificando:

- Unidades de valor são explícitas (reais/Decimal).
- Precisão decimal é preservada.
- Janelas de data são claras e testadas.
- Queries são escopadas por `userId`.
- Leituras de analytics caras são limitadas.
- Comportamento com dataset vazio é testado.
- Lógica de categorias evita correspondência frágil por nome de exibição quando metadados existem.
