---
description: Revisao de dominio financeiro. Execute ao alterar calculos de investimentos ou financiamentos.
allowed-tools: Read, Glob, Grep
---

Revise a logica de patrimonio:

- Os enums de tipo e status estao corretos (InvestmentType, InvestmentStatus, FinancingType, FinancingStatus)?
- Os calculos de saldo devedor e parcelas estao corretos?
- Os dados estao escopados por `userId`?
- Status terminais (redeemed, matured, paid_off, cancelled) sao tratados corretamente?
- Existem testes com dados de borda (investimento zerado, financiamento quitado)?
- Valores monetarios usam `Decimal` com precisao (15,2)?
- O calculo de patrimonio liquido exclui status terminais?
