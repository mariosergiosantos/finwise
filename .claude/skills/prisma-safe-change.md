---
name: prisma-safe-change
description: Use ao modificar prisma/schema.prisma, criar ou revisar migracoes, otimizar queries Prisma, definir relacoes ou indices neste microservico.
---

# Mudanca Segura no Prisma

Mudancas no schema devem preservar dados e ser seguras para producao.

## Workflow

1. Inspecione `prisma/schema.prisma` antes de editar.
2. Defina se a mudanca e aditiva (nova coluna/tabela) ou destrutiva (remocao, renomeacao).
3. Para colunas obrigatorias novas: adicione valor padrao ou use migracao em duas fases.
4. Para remocoes: deprecie antes, remova em release subsequente.
5. Execute `npx prisma migrate dev --name <descricao>` para criar a migracao.
6. Execute `npx prisma generate` para regenerar o cliente.
7. Atualize mocks de testes para refletir o novo schema.
8. Execute `npm test` para confirmar que nao ha regressoes.

## Padroes de Alto Risco

- Update ou delete somente por `id` sem `userId` - violacao de ownership.
- Coluna obrigatoria sem valor padrao - quebra migracao em producao.
- Edicoes em arquivos de migracao historicos - invalida o historico de migracao.
- Remocao de indice usado em queries criticas - degradacao de performance.

## Regras Locais

- Nunca edite arquivos de migracao historicos.
- Indices: adicione para filtros por `userId`, `categoryId` e campos de data em queries frequentes.
- Relacionamentos: documente o motivo do `onDelete` escolhido.
- Importe Prisma de `src/lib/prisma` nos modulos; nunca instancie `PrismaClient` direto.
- Apos mudanca de schema: execute `npx prisma generate` antes de `npm run build`.
