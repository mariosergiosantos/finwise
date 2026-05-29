---
name: prisma-safe-change
description: Use ao modificar prisma/schema.prisma, criar migracoes, otimizar queries ou definir relacoes e indices neste microservico.
---

# Mudancas Seguras no Prisma

Mudancas no schema e nas queries precisam ser seguras em producao.

## Workflow

1. Inspecione o modelo alvo em `prisma/schema.prisma`.
2. Verifique ownership: adicione `userId` e filtros seguros a modelos de usuario.
3. Verifique `onDelete` nas relacoes (Cascade para entidades filhas do usuario).
4. Para colunas obrigatorias novas: defina `@default` ou prepare backfill antes da migracao.
5. Adicione indices para campos frequentes em WHERE, ORDER BY e JOIN.
6. Crie a migracao: `npx prisma migrate dev --name <descricao>`.
7. Execute `npx prisma generate` apos mudancas.
8. Atualize testes e mocks Prisma.

## Padroes de Alto Risco

- Update ou delete somente por `id` sem `userId`.
- Coluna NOT NULL sem valor padrao ou backfill.
- Remocao de coluna sem migracao.
- Edicao de SQL em migracao historica.
