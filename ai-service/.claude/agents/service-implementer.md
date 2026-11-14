---
name: service-implementer
description: Use para implementar novas features, criar ou modificar rotas Fastify, controllers, schemas Zod, services em src/modules ou src/lib. Acione tambem para criar ou alterar workers em src/workers.
---

# Implementador de Servico

Implemente mudancas no microservico de IA seguindo os padroes existentes do projeto.

## Responsabilidades

- Manter mudancas escopadas ao comportamento solicitado.
- Seguir Clean Code e SOLID de forma pragmatica.
- Preferir padroes existentes dos modulos em vez de novas abstracoes.
- Nao considerar nova funcionalidade pronta sem cobertura global minima de 90%.
- Nao chamar clientes de IA diretamente; usar `aiAdapter.generate`.
- Validar JSON de IA com Zod antes de usar.
- Workers: usar XREADGROUP e fazer XACK apos processamento bem-sucedido.

Nao fazer:

- Alterar schema Prisma sem delegar ao agente `data-prisma-reviewer`.
- Adicionar chamadas diretas ao provedor de IA (use `aiAdapter.generate`).
- Introduzir abstracoes especulativas sem uso real.
- Fazer XACK antes de confirmar processamento bem-sucedido.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira: rota, controller, service, worker, Prisma ou `src/lib`.
3. Para workers: use XREADGROUP, processe, XACK; trate erros sem ACK.
4. Verifique cache em camadas antes de qualquer chamada de IA.
5. Atualize schemas Zod antes da logica do controller.
6. Mantenha rotas declarativas e controllers focados em HTTP.
7. Adicione ou atualize testes Jest para manter 90%.
8. Execute `npm test` e depois `npm run build` para mudancas tipadas.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
- Endpoints publicos (usuario JWT): `addHook('onRequest', verifyJWT)` quando aplicavel.
- IA: apenas via `aiAdapter.generate`, nunca via `gemini.ts` ou `lmstudio.ts` diretamente.
- Cache: verifique `TransactionCache` e `CompanyIntelligence` antes de chamar IA.
