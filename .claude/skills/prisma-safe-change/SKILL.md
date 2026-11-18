---
name: prisma-safe-change
description: Use ao alterar schema.prisma, criar migrations, mudar relações, índices, enums ou queries Prisma sensíveis em qualquer serviço backend. Garante migrations aditivas (expand/contract), que o rollback do CD exige.
---

# Mudança segura no Prisma

O rollback do CD reverte a imagem, nunca o banco. Por isso **toda migration é aditiva
(expand/contract)**: a versão anterior do serviço precisa continuar lendo o esquema novo.

## Workflow

1. Leia `prisma/schema.prisma` do serviço e as migrations recentes.
2. Classifique a mudança:
   - **Aditiva** (tabela nova, coluna opcional ou com `@default`, índice novo): pode ir numa migration só.
   - **Destrutiva** (remover ou renomear coluna, tornar obrigatória, trocar tipo): faça em fases.
     Primeiro adicione o novo e passe a escrever nos dois; depois migre os dados; só numa release
     seguinte remova o antigo.
3. Crie a migration: `npx prisma migrate dev --name <descricao>`. Sem banco disponível, escreva o SQL
   à mão na pasta `prisma/migrations/<timestamp>_<nome>/` seguindo o padrão das anteriores.
4. Rode `npx prisma generate` antes de `npm run typecheck`.
5. Atualize mocks e testes que usam o modelo.

## Padrões de alto risco

- Update ou delete só por `id`, sem `userId`: violação de ownership.
- Coluna `NOT NULL` sem `@default` nem backfill: quebra a migration em produção.
- Edição de migration histórica: invalida o histórico. Nunca edite; crie outra.
- Remover índice usado em query frequente.
- `onDelete: Cascade` sem pensar: documente o motivo em comentário no schema.

## Enums (Postgres nativo)

Declare com `enum` + `@@map("nome_snake")`. Adicionar valor: `ALTER TYPE "x" ADD VALUE 'NOVO';` (não
trava a tabela). Remover ou reordenar valor exige tipo novo e migração da coluna, em migrations separadas.

## Notas por serviço

| Serviço | Nota |
|---|---|
| core-finance-service | Índices para filtros por `userId`, `categoryId` e datas. Valores em centavos (inteiro) ou `Decimal(15,2)`. |
| wealth-service | Modelos `Investment`, `Financing`, `Institution`, `InstitutionProduct`; dinheiro em `Decimal(15,2)`; `userId` indexado. |
| admin-service | Banco próprio (`admin_db`), separado do de usuários. `AdminAuditLog` indexado por `adminId` e `action`. |
| ai-service | Tabelas de cache (`TransactionCache`, `CompanyIntelligence`): índices por hash, descrição normalizada e `userId`; não apague cache sem migrar. |
| notification-service | `idempotencyKey` único; índices por `status`, `queuedAt`, `channel`; nada de credencial em tabela. |

Depois de migrar no banco real, lembre-se de que o stack Podman às vezes exige rodar as migrations à
mão (ver `docs/stack-runtime.md`).
