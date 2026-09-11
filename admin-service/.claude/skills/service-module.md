---
name: service-module
description: Use ao criar ou alterar modulos, rotas Fastify, schemas Zod, controllers ou services. Aplica-se a tarefas em src/modules e src/lib.
---

# Modulo de Servico Administrativo

Use o formato existente do modulo antes de adicionar abstracoes.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira: rota, controller, service ou Prisma.
3. Determine role necessario: SUPERADMIN ou SUPPORT.
4. Atualize schemas Zod antes da logica do controller.
5. Garanta que `logAdminAction()` e chamado em operacoes de escrita.
6. Mantenha controllers focados em HTTP.
7. Adicione testes Jest para manter 90%.
8. Execute `npm test` e `npm run build`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Rotas protegidas: `addHook('onRequest', verifyAdminJWT)`.
- Operacoes SUPERADMIN: `addHook('onRequest', requireSuperAdmin)`.
- Auditoria obrigatoria em toda operacao de escrita via `logAdminAction()`.
