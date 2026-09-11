---
name: financial-domain-rules
description: Use ao alterar calculos de investimentos, financiamentos, taxa de juros, saldo devedor ou logica monetaria neste microservico.
---

# Regras de Dominio Financeiro - Patrimonio

Calculos de patrimonio devem ser precisos e consistentes.

## Workflow

1. Identifique o calculo afetado: investimento, financiamento ou patrimonio liquido.
2. Verifique enums: InvestmentType, InvestmentStatus, FinancingType, FinancingStatus.
3. Para financiamentos: verifique calculo de saldo devedor e parcelas restantes.
4. Para investimentos: verifique valor atual vs. valor aplicado.
5. Trate status terminais (redeemed, matured, paid_off, cancelled) corretamente.
6. Adicione testes com dados de borda.

## Regras Locais

- Valores monetarios em decimal(15,2) para evitar floating-point.
- Patrimonio liquido = soma(investimentos ativos) - soma(financiamentos ativos saldo_devedor).
- InstitutionProduct e vinculado a Institution por `institutionId`.
- Status terminais nao entram no calculo de patrimonio ativo.

## Enums de Referencia

InvestmentType: fixed_income | variable_income | private_pension | funds | savings | crypto | others
InvestmentStatus: active | redeemed | matured
FinancingType: real_estate | vehicle | personal | education | other
FinancingStatus: active | paid_off | cancelled
