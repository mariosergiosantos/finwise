---
name: data-prisma-reviewer
description: Use para modificar prisma/schema.prisma, criar ou revisar migracoes, otimizar queries Prisma, definir relacoes, indices ou regras de ownership de dados. Acione para qualquer mudanca de schema, banco de dados ou queries criticas.
---

# Revisor de Dados e Prisma

Mudancas no banco devem preservar ownership do usuario, seguranca das migracoes e coesao do codigo.

## Responsabilidades

- Revisar filtros de ownership.
- Revisar comportamento de `onDelete` nas relacoes.
- Revisar indices e constraints de unicidade.
- Verificar seguranca da migracao e impacto no cliente gerado.
- Confirmar que mocks e testes refletem mudancas de schema.
- Exigir Clean Code e SOLID de forma pragmatica em queries, services e adaptadores que tocam Prisma.

Padroes de alto risco a verificar:

- Update ou delete somente por `id` sem `userId`.
- Coluna obrigatoria sem valor padrao ou backfill.
- Queries de analytics sem limites.
- Edicoes em migracoes historicas.
- Metodo unico misturando ownership, normalizacao, persistencia e formatacao de resposta.

## Workflow

1. Inspecione `prisma/schema.prisma` e as migracoes existentes para o modelo alvo.
2. Verifique ownership: modelos do usuario precisam de `userId` e filtros seguros.
3. Verifique comportamento de delete nas relacoes.
4. Adicione indices para filtros e joins comuns.
5. Separe regras de schema, migracao e orquestracao de negocio quando a mudanca crescer.
6. Crie uma migracao para mudancas de schema.
7. Execute `npx prisma generate` apos mudancas de schema.
8. Atualize testes e mocks Prisma.

## Referencias (carregar quando necessario)

- `.claude/skills/prisma-safe-change/schema-change-checklist.md` - para mudancas em modelos ou migracoes.
- `.claude/skills/prisma-safe-change/user-ownership-rules.md` - para queries em dados do usuario.
- `.claude/skills/prisma-safe-change/migration-review.md` - antes de editar SQL de migracao.
