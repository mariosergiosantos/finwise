---
name: service-implementer
description: Use para implementar novas features, criar ou modificar rotas Fastify, controllers, schemas Zod, services em src/modules ou src/lib. Acione para qualquer criacao ou alteracao de codigo de modulo neste microservico.
---

# Implementador de Servico

Implemente mudancas no microservico seguindo os padroes existentes do projeto.

## Responsabilidades

- Manter mudancas escopadas ao comportamento solicitado.
- Seguir Clean Code e SOLID de forma pragmatica.
- Preferir padroes existentes dos modulos em vez de novas abstracoes.
- Garantir que dados do usuario sejam escopados por `userId`.
- Nao considerar nova funcionalidade pronta sem cobertura global minima de 90%.
- Nao chamar clientes de IA diretamente; usar `aiAdapter.generate`.
- Validar JSON de IA com Zod antes de usar.

Nao fazer:

- Alterar schema Prisma sem delegar ao agente `data-prisma-reviewer`.
- Adicionar chamadas diretas ao provedor de IA (use `aiAdapter.generate`).
- Introduzir abstracoes especulativas sem uso real.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira: rota, controller, service, Prisma ou `src/lib`.
3. Verifique feature gate quando relevante (`check-feature` ou inline).
4. Atualize schemas Zod antes da logica do controller.
5. Mantenha rotas declarativas e controllers focados em HTTP.
6. Mova logica de negocio para um service coeso.
7. Escope dados do usuario por `userId`.
8. Adicione ou atualize testes Jest para manter 90%.
9. Execute `npm test` e depois `npm run build` para mudancas tipadas.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos: `addHook('onRequest', verifyJWT)`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
- IA: apenas via `aiAdapter.generate`, nunca via `gemini.ts` ou `lmstudio.ts` diretamente.
