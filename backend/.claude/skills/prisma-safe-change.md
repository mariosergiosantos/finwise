---
name: prisma-safe-change
description: Use ao modificar prisma/schema.prisma, migracoes, queries Prisma, regras de ownership de dados, relacoes, indices ou comportamento baseado em banco de dados.
---

# Mudanca Segura no Prisma

Mudancas no banco devem preservar ownership do usuario, seguranca das migracoes e coesao do desenho.

## Workflow

1. Inspecione `prisma/schema.prisma` e as migracoes existentes para o modelo alvo.
2. Verifique ownership: modelos do usuario precisam de `userId` e filtros seguros.
3. Verifique comportamento de delete nas relacoes.
4. Adicione indices para filtros e joins comuns.
5. Aplique Clean Code e SOLID de forma pragmatica: separe schema, migracao, query e orquestracao de negocio quando a mudanca crescer.
6. Crie uma migracao para mudancas de schema.
7. Execute `npx prisma generate` apos mudancas de schema.
8. Atualize testes e mocks Prisma.

## Referencias Obrigatorias

- Leia `.claude/skills/prisma-safe-change/schema-change-checklist.md` para mudancas em modelos ou migracoes.
- Leia `.claude/skills/prisma-safe-change/user-ownership-rules.md` para queries em dados do usuario.
- Leia `.claude/skills/prisma-safe-change/migration-review.md` antes de editar SQL de migracao.
