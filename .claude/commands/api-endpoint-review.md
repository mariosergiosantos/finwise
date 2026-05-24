---
description: Revisao de endpoint de API. Execute ao adicionar ou alterar um endpoint Fastify.
allowed-tools: Read, Glob, Grep
---

Revise o endpoint atual verificando:

- A rota possui `tags`, `summary` e `security` de auth quando protegida.
- A rota protegida registra `verifyJWT`.
- Body, params e querystring usam schemas Zod.
- O controller faz parse explicito dos inputs usados fora da validacao do Fastify.
- O controller permanece fino e nao concentra regra de negocio extensa.
- Registros do usuario sao escopados por `userId`.
- Create retorna 201.
- Delete retorna 204 quando bem-sucedido.
- Caminhos de nao encontrado, proibido, conflito e validacao sao testados quando relevante.
- Descricoes Swagger evitam detalhes de implementacao e secrets.
- O desenho do endpoint respeita Clean Code e SOLID de forma pragmatica: responsabilidades claras, dependencias explicitas e sem abstracoes genericas sem uso real.
