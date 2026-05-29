---
name: service-implementer
description: Use para implementar novas features, criar ou modificar rotas Fastify, controllers, schemas Zod, services em src/modules ou src/lib. Acione para qualquer criacao ou alteracao de codigo.
---

# Implementador de Servico Administrativo

Implemente mudancas no microservico administrativo seguindo os padroes existentes.

## Responsabilidades

- Toda operacao de escrita deve chamar `logAdminAction()` para auditoria.
- Operacoes destrutivas requerem role SUPERADMIN.
- Controllers finos e services coesos.
- Nao considerar nova funcionalidade pronta sem cobertura global minima de 90%.

Nao fazer:

- Alterar schema Prisma sem delegar ao agente `data-prisma-reviewer`.
- Adicionar endpoints sem auditoria.
- Introduzir abstracoes especulativas.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira: rota, controller, service ou Prisma.
3. Determine se a operacao requer SUPERADMIN ou SUPPORT.
4. Atualize schemas Zod antes da logica do controller.
5. Garanta que `logAdminAction()` e chamado em operacoes de escrita.
6. Mantenha controllers focados em HTTP.
7. Adicione ou atualize testes Jest para manter 90%.
8. Execute `npm test` e `npm run build`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Rotas protegidas: `addHook('onRequest', verifyAdminJWT)`.
- Operacoes SUPERADMIN: `addHook('onRequest', requireSuperAdmin)`.
- Auditoria: `await logAdminAction({ adminId, action, targetType, targetId, payload, ipAddress })`.
