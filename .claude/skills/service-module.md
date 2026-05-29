---
name: service-module
description: Use ao criar ou alterar modulos, rotas Fastify, schemas Zod, controllers ou services. Aplica-se a tarefas em src/modules e src/lib.
---

# Modulo de Servico

Use o formato existente do modulo antes de adicionar abstracoes.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira da mudanca antes de codar.
3. Verifique feature gate quando relevante.
4. Atualize schemas compartilhados antes da logica do controller.
5. Mantenha rotas declarativas e controllers focados em HTTP.
6. Mova logica de negocio para um service.
7. Acesso de IA apenas via `aiAdapter.generate`.
8. Escope dados do usuario por `userId`.
9. Adicione testes Jest para manter 90% de cobertura.
10. Execute `npm test` e depois `npm run build`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos: `addHook('onRequest', verifyJWT)`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
- IA: apenas via `aiAdapter.generate`.
- JSON de IA: sempre valide com Zod antes de usar.
