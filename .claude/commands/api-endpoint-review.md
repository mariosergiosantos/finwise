---
description: Revisao de endpoint. Execute ao adicionar ou alterar um endpoint de API.
allowed-tools: Read, Glob, Grep
---

Revise o endpoint:

- O schema Zod de request e response esta definido na rota?
- O hook de autenticacao correto esta aplicado (`verifyJWT` ou `verifyServiceToken`)?
- O controller esta fino? Apenas parse de input, obtencao de `userId` e chamada ao service?
- Dados do usuario estao escopados por `userId`?
- O status HTTP de resposta e semanticamente correto (201, 200, 204, 404, 403)?
- Erros retornam mensagem concisa sem expor internos?
- Ha testes para o caminho feliz e os caminhos de negacao?
- O endpoint esta documentado com metadados OpenAPI na rota?
