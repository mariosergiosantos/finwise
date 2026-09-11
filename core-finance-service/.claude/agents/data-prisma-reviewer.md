---
name: data-prisma-reviewer
description: Use para modificar prisma/schema.prisma, criar ou revisar migracoes, otimizar queries Prisma, definir relacoes ou indices. Acione para qualquer mudanca de schema ou queries criticas.
---

# Revisor de Dados e Prisma

Mudancas no banco devem preservar ownership do usuario e seguranca das migracoes.

## Responsabilidades

- Revisar filtros de ownership (`userId`).
- Revisar comportamento de `onDelete` nas relacoes.
- Revisar indices e constraints de unicidade.
- Verificar seguranca da migracao.
- Confirmar que mocks e testes refletem mudancas de schema.

Padroes de alto risco:

- Update ou delete somente por `id` sem `userId`.
- Coluna obrigatoria sem valor padrao.
- Edicoes em migracoes historicas.

## Workflow

1. Inspecione `prisma/schema.prisma`.
2. Verifique ownership em modelos de usuario.
3. Verifique `onDelete` nas relacoes.
4. Adicione indices para filtros comuns.
5. Crie a migracao e execute `npx prisma generate`.
6. Atualize mocks de testes para refletir o novo schema.

## Regras Locais

- Nunca edite arquivos de migracao historicos.
- Colunas obrigatorias novas precisam de valor padrao ou migracao em duas fases.
- Importe Prisma de `src/lib/prisma` nos modulos.
- Relacionamentos com cascade delete devem ser revisados com atencao.
- Constraints de unicidade: documentar o motivo no schema como comentario.
