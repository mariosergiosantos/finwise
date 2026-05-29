---
description: Revisao de endpoint. Execute ao adicionar ou alterar um endpoint neste microservico.
allowed-tools: Read, Glob, Grep
---

Revise o endpoint conforme:

- O schema Zod do endpoint cobre todos os inputs (body, params, query, headers)?
- O endpoint esta protegido por `verifyJWT` ou `verifyServiceToken` quando necessario?
- Os dados retornados sao escopados por `userId`?
- O endpoint tem rate limit se for publico ou de custo elevado?
- O endpoint retorna erros HTTP corretos (400 validacao, 401 auth, 403 authz, 409 conflito)?
- O endpoint esta documentado com metadados OpenAPI (`summary`, `tags`, `description`)?
- Se o endpoint altera plano, o evento `billing.plan_updated` e publicado?
- Existem testes para o caminho feliz e os principais caminhos de negacao?
