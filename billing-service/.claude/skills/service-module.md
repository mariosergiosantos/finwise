---
name: service-module
description: Use ao criar ou alterar modulos, rotas Fastify, schemas Zod, controllers ou services neste microservico. Aplica-se a tarefas em src/modules e src/lib.
---

# Modulo de Servico

Use o formato existente do modulo antes de adicionar abstracoes.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira da mudanca antes de codar: rota, controller, service, Prisma ou `src/lib`.
3. Atualize schemas compartilhados antes da logica do controller.
4. Mantenha rotas declarativas: hooks, schemas Zod, metadados OpenAPI, handler do controller.
5. Mantenha controllers focados em preocupacoes HTTP.
6. Mova logica de negocio reutilizavel para um service.
7. Aplique Clean Code e SOLID de forma pragmatica.
8. Escope dados do usuario por `userId` em cada leitura, atualizacao ou exclusao.
9. Ao alterar plano de usuario, publicar evento `billing.plan_updated` via `src/lib/events.ts`.
10. Adicione ou atualize testes Jest focados para manter cobertura global em 90%.
11. Execute o comando de teste de menor escopo util, depois `npm run build`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos: `addHook('onRequest', verifyJWT)`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
- Nao registre em log secrets, tokens ou senhas.
- Use `src/lib/feature-keys.ts` para verificar features habilitadas por plano.
