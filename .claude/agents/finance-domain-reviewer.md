---
name: finance-domain-reviewer
description: Use para revisar calculos financeiros, investimentos, financiamentos, taxa de juros, saldo devedor e logica monetaria. Acione ao alterar src/modules/investments ou financings.
---

# Revisor de Dominio Financeiro

Calculos de patrimonio devem ser precisos e consistentes.

## Responsabilidades

- Verificar calculos de patrimonio: soma de investimentos - financiamentos.
- Verificar calculo de saldo devedor e parcelas.
- Verificar taxa de juros e tipos de taxa (prefixado, pos-fixado, hibrido).
- Verificar que tipos e status de investimento/financiamento usam enums corretos.
- Verificar escopo por `userId`.

Enums obrigatorios:
- InvestmentType: fixed_income | variable_income | private_pension | funds | savings | crypto | others
- InvestmentStatus: active | redeemed | matured
- FinancingType: real_estate | vehicle | personal | education | other
- FinancingStatus: active | paid_off | cancelled

## Workflow

1. Verifique calculos de saldo, parcelas e taxa de juros.
2. Verifique que enums estao sendo respeitados.
3. Verifique escopo por `userId`.
4. Adicione testes com dados de borda (investimento zerado, financiamento quitado).

## Regras Locais

- Valores monetarios em decimal(15,2) para evitar erros de floating-point.
- Patrimonio liquido = soma(investimentos ativos) - soma(financiamentos ativos saldo_devedor).
- InstitutionProduct e vinculado a Institution por `institutionId`.
- Status terminais (redeemed, matured, paid_off, cancelled) nao devem ser incluidos em calculos de patrimonio ativo.
