---
description: Use ao alterar Prisma schema, migracoes, indices ou queries neste microservico.
---

# Prisma Safe Change

1. Prefira campos auditaveis e indices nos filtros reais (`status`, `queuedAt`, `channel`).
2. Evite armazenar secrets ou credenciais em tabelas.
3. Mantenha `idempotencyKey` unico para evitar duplicidade de integracoes.
4. Rode `npx prisma generate` apos mudar o schema.
5. Planeje migracao com `npx prisma migrate dev` quando houver banco disponivel.

## Enums

Este servico usa `CREATE TYPE ... AS ENUM` (padrao Postgres nativo), igual aos demais
microservicos do FinWise Hub. No schema Prisma declare com `enum` + `@@map`:

```prisma
enum NotificationStatus {
  QUEUED
  PROCESSING
  SENT
  FAILED
  CANCELLED

  @@map("notification_status")
}
```

A migration gerada pelo Prisma fica como `CREATE TYPE "notification_status" AS ENUM (...)`.

## Adicionando um novo valor ao enum

Use `ALTER TYPE ... ADD VALUE` — nao requer lock de tabela nem scan de linhas:

```sql
-- AlterEnum
ALTER TYPE "notification_status" ADD VALUE 'NOVO_VALOR';
```

Para remover um valor ou reordenar, o Postgres nao suporta diretamente: crie um novo
tipo, migre a coluna e exclua o tipo antigo em migracoes separadas.
