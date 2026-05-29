---
description: Revisao de endpoint de API. Execute ao adicionar ou alterar um endpoint neste microservico.
allowed-tools: Read, Glob, Grep
---

Revise o endpoint:

- O endpoint esta registrado corretamente no arquivo de rotas do modulo?
- O schema Zod de request (body, params, querystring) esta definido e aplicado?
- O schema Zod de response esta definido para documentacao OpenAPI?
- O hook de autenticacao correto esta aplicado (`verifyJWT` ou `verifyServiceToken`)?
- O controller esta focado em HTTP (parse de input, chamada ao service, envio de resposta)?
- Logica de negocio complexa esta no service, nao no controller?
- Dados do usuario estao escopados por `userId` (obtido de `request.user.sub`)?
- Feature gate e verificado quando o endpoint acessa funcionalidades premium?
- O endpoint retorna codigos HTTP corretos (200, 201, 400, 401, 403, 404, 500)?
- Ha testes de integracao cobrindo o caminho feliz e os principais caminhos de erro?
