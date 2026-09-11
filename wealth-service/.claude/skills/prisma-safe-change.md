---
name: prisma-safe-change
description: Use ao alterar prisma/schema.prisma, criar migracoes, adicionar relacoes, indices ou queries Prisma.
---

# Mudanca Segura no Prisma

Toda mudanca de schema deve ser segura em producao e reversa quando possivel.

## Workflow

1. Leia o schema atual em `prisma/schema.prisma`.
2. Classifique a mudanca: aditiva (segura) ou destrutiva (requer cuidado).
3. Para mudancas aditivas: adicione campo com valor default ou opcional.
4. Para mudancas destrutivas: migre dados antes de remover campo.
5. Verifique indices em campos usados em `where` e `orderBy`.
6. Execute `npx prisma migrate dev --name <descricao>` em desenvolvimento.
7. Execute `npx prisma generate` para regenerar o cliente.
8. Verifique que queries filtram por `userId` onde aplicavel.

## Regras Locais

- Modelos: Investment, Financing, Institution, InstitutionProduct.
- Enums: InvestmentType, InvestmentStatus, FinancingType, FinancingStatus.
- Campos monetarios: tipo `Decimal` com precisao (15,2).
- Indices obrigatorios: `userId` em Investment e Financing.
- Relacao: InstitutionProduct -> Institution via `institutionId`.
- Nunca faca DROP de coluna com dados sem migracao de dados previa.
