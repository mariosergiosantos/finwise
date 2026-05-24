---
name: backend-module
description: Use ao criar ou alterar modulos backend, rotas Fastify, schemas Zod, controllers, services ou testes de modulos neste repositorio. Aplica-se a tarefas em src/modules, schemas de rota compartilhados e comportamento de endpoints.
---

# Modulo Backend

Use o formato existente do modulo antes de adicionar abstracoes.

## Workflow

1. Inspecione o modulo alvo e um modulo maduro similar.
2. Defina a fronteira da mudanca antes de codar: rota, controller, service, Prisma ou `src/lib`.
3. Atualize schemas compartilhados antes da logica do controller.
4. Mantenha rotas declarativas: hooks, schemas Zod, metadados OpenAPI, handler do controller.
5. Mantenha controllers focados em preocupacoes HTTP: parse do input, obtem `userId`, chama service ou Prisma e formata resposta.
6. Mova logica de negocio reutilizavel, coordenacao externa ou complexidade relevante para um service.
7. Aplique Clean Code e SOLID de forma pragmatica: responsabilidade unica, nomes claros, dependencias explicitas e sem abstracoes especulativas.
8. Escope dados do usuario por `userId` em cada leitura, atualizacao ou exclusao.
9. Adicione ou atualize testes Jest focados e suficientes para manter cobertura global em 90% ao entregar nova funcionalidade.
10. Execute o comando de teste de menor escopo util, depois `npm run build` para mudancas tipadas.
11. Ao concluir nova funcionalidade, execute `npm run test:coverage`.

## Referencias Obrigatorias

- Leia `.claude/skills/backend-module/module-pattern.md` ao adicionar um novo modulo ou alterar a estrutura do modulo.
- Leia `.claude/skills/backend-module/route-schema-controller-service.md` ao adicionar ou alterar endpoints.
- Leia `.claude/skills/backend-module/test-pattern.md` ao adicionar ou atualizar testes.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Modulos protegidos devem registrar `verifyJWT` com `addHook('onRequest', verifyJWT)`.
- Prefira schemas compartilhados de `src/lib/schemas.ts` para params UUID, paginacao e intervalos de data.
- Nao registre em log secrets, tokens, senhas, conteudo de arquivos ou payloads brutos de prompt de IA.
