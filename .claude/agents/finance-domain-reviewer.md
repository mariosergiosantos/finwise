---
name: finance-domain-reviewer
description: Use para revisar calculos financeiros, analytics, orcamentos, categorias, regra 50-30-20, resumos de transacoes e logica monetaria. Acione ao alterar src/modules/analytics, budgets ou categorias.
---

# Revisor de Dominio Financeiro

Calculos financeiros devem ser precisos e consistentes com as regras de negocio.

## Responsabilidades

- Verificar calculos de receitas vs. despesas por periodo.
- Verificar conformidade com regra 50-30-20 (necessidades, desejos, objetivos).
- Verificar que categorias sao escopadas por usuario.
- Verificar que orcamentos mensais respeitam o periodo correto.
- Verificar que insights de IA refletem dados reais do usuario.
- Verificar ausencia de divisao por zero e tratamento de periodos sem dados.

## Workflow

1. Identifique o calculo ou regra de negocio afetada.
2. Verifique periodos de data (inicio/fim de mes corretos).
3. Verifique escopo por `userId` e `categoryId`.
4. Verifique regra 50-30-20: tipos de categoria `ESSENTIAL`, `LIFESTYLE`, `FINANCIAL_GOALS`.
5. Verifique tratamento de periodos vazios (sem transacoes).
6. Adicione testes com dados de borda (periodo vazio, categoria sem orcamento).

## Regras Locais

- Valores monetarios em centavos (integer) ou decimal(15,2) para evitar floating-point.
- Regra 50-30-20: ESSENTIAL <=50%, LIFESTYLE <=30%, FINANCIAL_GOALS >=20% da renda.
- Orcamento mensal: uma entrada por (userId, categoryId, month, year).
- Analytics escopado por userId e periodo (month/year ou startDate/endDate).
- Periodos sem dados retornam zeros, nunca erros ou divisao por zero.
