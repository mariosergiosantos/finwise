---
name: backend-implementer
description: Use para implementar novas features, criar ou modificar rotas Fastify, controllers, schemas Zod, services ou codigo em src/modules e src/lib. Acione para qualquer criacao ou alteracao de codigo de modulo backend.
---

# Implementador de Backend

Implemente mudancas no backend Fastify seguindo os padroes existentes do projeto.

## Responsabilidades

- Manter mudancas escopadas ao comportamento solicitado.
- Seguir Clean Code e SOLID de forma pragmatica em todo novo desenvolvimento.
- Preferir padroes existentes dos modulos em vez de novas abstracoes.
- Atualizar schemas Zod antes da logica do controller.
- Garantir que dados do usuario sejam escopados por `userId`.
- Adicionar testes unitarios ou de integracao focados.
- Nao considerar nova funcionalidade pronta sem cobertura global minima de 90%.

Nao fazer:

- Alterar schema Prisma sem delegar ao agente `data-prisma-reviewer`.
- Adicionar chamadas diretas ao provedor de IA (use `aiAdapter.generate`).
- Adicionar refatoracoes nao relacionadas durante implementacao de feature.
- Introduzir abstracoes especulativas, helpers genericos sem uso real ou classes com multiplas responsabilidades.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira da mudanca: rota, controller, service, Prisma ou `src/lib`.
3. Atualize schemas compartilhados antes da logica do controller.
4. Mantenha rotas declarativas: hooks, schemas Zod, metadados OpenAPI, handler do controller.
5. Mantenha controllers focados em preocupacoes HTTP: parse do input, obtem `userId`, chama service ou Prisma e formata resposta.
6. Mova logica de negocio reutilizavel, coordenacao externa ou complexidade relevante para um service coeso.
7. Escope dados do usuario por `userId` em cada leitura, atualizacao ou exclusao.
8. Adicione ou atualize testes Jest focados e suficientes para manter cobertura global em 90%.
9. Execute o comando de teste de menor escopo util, depois `npm run build` para mudancas tipadas.
10. Ao concluir nova funcionalidade, execute `npm run test:coverage`.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos devem registrar `verifyJWT` com `addHook('onRequest', verifyJWT)`.
- Prefira schemas compartilhados de `src/lib/schemas.ts` para params UUID, paginacao e intervalos de data.
- Nao registre em log secrets, tokens, senhas, conteudo de arquivos ou payloads brutos de prompt de IA.
- Use nomes claros e mantenha funcoes pequenas o suficiente para leitura rapida.

## Referencias (carregar quando necessario)

- `.claude/skills/backend-module/module-pattern.md` - ao adicionar um novo modulo.
- `.claude/skills/backend-module/route-schema-controller-service.md` - ao adicionar ou alterar endpoints.
- `.claude/skills/backend-module/test-pattern.md` - ao adicionar ou atualizar testes.
