---
name: prisma-safe-change
description: Use ao modificar prisma/schema.prisma, migrações, queries Prisma, regras de ownership de dados, relações, índices ou comportamento baseado em banco de dados.
---

# Mudança Segura no Prisma

Mudanças no banco devem preservar ownership do usuário e segurança das migrações.

## Workflow

1. Inspecione `prisma/schema.prisma` e as migrações existentes para o modelo alvo.
2. Verifique ownership: modelos do usuário precisam de `userId` e filtros seguros.
3. Verifique comportamento de delete nas relações.
4. Adicione índices para filtros e joins comuns.
5. Crie uma migração para mudanças de schema.
6. Execute `npx prisma generate` após mudanças de schema.
7. Atualize testes e mocks Prisma.

## Referências Obrigatórias

- Leia `.claude/skills/prisma-safe-change/schema-change-checklist.md` para mudanças em modelos ou migrações.
- Leia `.claude/skills/prisma-safe-change/user-ownership-rules.md` para queries em dados do usuário.
- Leia `.claude/skills/prisma-safe-change/migration-review.md` antes de editar SQL de migração.
