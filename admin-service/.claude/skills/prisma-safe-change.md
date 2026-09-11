---
name: prisma-safe-change
description: Use ao alterar prisma/schema.prisma do admin_db, criar migracoes, adicionar relacoes, indices ou queries Prisma.
---

# Mudanca Segura no Prisma - Admin DB

Toda mudanca de schema deve ser segura em producao e reversa quando possivel.

## Workflow

1. Leia o schema atual em `prisma/schema.prisma`.
2. Confirme que este e o admin_db, separado do banco de usuarios finais.
3. Classifique a mudanca: aditiva (segura) ou destrutiva (requer cuidado).
4. Para mudancas aditivas: adicione campo com valor default ou opcional.
5. Para mudancas destrutivas: migre dados antes de remover campo.
6. Verifique indices em campos usados em `where` e `orderBy`.
7. Execute `npx prisma migrate dev --name <descricao>` em desenvolvimento.
8. Execute `npx prisma generate` para regenerar o cliente.

## Regras Locais

- Modelos: AdminUser, AdminAuditLog.
- AdminUser: campos email, passwordHash, role (SUPERADMIN | SUPPORT), isActive.
- AdminAuditLog: campos adminId, action, targetType, targetId, payload, ipAddress, createdAt.
- Indices obrigatorios: `adminId` em AdminAuditLog, `action` para consultas de auditoria.
- Nunca faca DROP de coluna com dados sem migracao previa.
- DATABASE_URL aponta para admin_db separado.
