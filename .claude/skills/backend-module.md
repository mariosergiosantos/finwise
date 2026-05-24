---
name: backend-module
description: Use ao criar ou alterar módulos backend, rotas Fastify, schemas Zod, controllers, services ou testes de módulos neste repositório. Aplica-se a tarefas em src/modules, schemas de rota compartilhados e comportamento de endpoints.
---

# Módulo Backend

Use o formato existente do módulo antes de adicionar abstrações.

## Workflow

1. Inspecione o módulo alvo e um módulo maduro similar.
2. Atualize schemas compartilhados antes da lógica do controller.
3. Mantenha rotas declarativas: hooks, schemas Zod, metadados OpenAPI, handler do controller.
4. Mantenha controllers focados em preocupações HTTP: parse do input, obtém `userId`, chama service ou Prisma, formata resposta.
5. Mova lógica de negócio reutilizável ou complexa para um service.
6. Escope dados do usuário por `userId` em cada leitura/atualização/exclusão.
7. Adicione ou atualize testes Jest focados e suficientes para manter cobertura global em 90% ao entregar nova funcionalidade.
8. Execute o comando de teste de menor escopo útil, depois `npm run build` para mudanças tipadas.
9. Ao concluir nova funcionalidade, execute `npm run test:coverage`.

## Referências Obrigatórias

- Leia `.claude/skills/backend-module/module-pattern.md` ao adicionar um novo módulo ou alterar a estrutura do módulo.
- Leia `.claude/skills/backend-module/route-schema-controller-service.md` ao adicionar ou alterar endpoints.
- Leia `.claude/skills/backend-module/test-pattern.md` ao adicionar ou atualizar testes.

## Regras Locais

- Importe o Prisma de `src/lib/prisma`.
- Use schemas de rota Zod com `fastify-type-provider-zod`.
- Módulos protegidos devem registrar `verifyJWT` com `addHook('onRequest', verifyJWT)`.
- Prefira schemas compartilhados de `src/lib/schemas.ts` para params UUID, paginação e intervalos de data.
- Não registre em log secrets, tokens, senhas, conteúdo de arquivos ou payloads brutos de prompt de IA.
