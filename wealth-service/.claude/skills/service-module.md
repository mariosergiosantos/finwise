---
name: service-module
description: Use ao criar ou alterar modulos, rotas Fastify, schemas Zod, controllers ou services. Aplica-se a tarefas em src/modules e src/lib.
---

# Modulo de Servico

Use o formato existente do modulo antes de adicionar abstracoes.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira: rota, controller, service ou Prisma.
3. Atualize schemas Zod antes da logica do controller.
4. Mantenha rotas declarativas e controllers focados em HTTP.
5. Mova logica de negocio para um service.
6. Escope dados do usuario por `userId`.
7. Adicione testes Jest para manter 90% de cobertura.
8. Execute `npm test` e `npm run build`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos: `addHook('onRequest', verifyJWT)`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
