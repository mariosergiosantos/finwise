---
description: Revisao de endpoint. Execute ao adicionar ou alterar um endpoint de API administrativo.
allowed-tools: Read, Glob, Grep
---

Revise o endpoint administrativo:

- O schema Zod de request e response esta definido na rota?
- O hook de autenticacao correto esta aplicado (`verifyAdminJWT` ou `requireSuperAdmin`)?
- A operacao requer SUPERADMIN ou SUPPORT e o hook correto esta em uso?
- O controller esta fino? Apenas parse de input, obtencao de admin ID e chamada ao service?
- A operacao de escrita chama `logAdminAction()` com todos os campos necessarios?
- O status HTTP de resposta e semanticamente correto (201, 200, 204, 404, 403)?
- Erros retornam mensagem concisa sem expor internos?
- Ha testes para: caminho feliz, SUPPORT sem acesso (403), token invalido (401)?
- O endpoint esta documentado com metadados OpenAPI na rota?
