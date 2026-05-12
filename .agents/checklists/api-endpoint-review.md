# Revisão de Endpoint de API

Use ao adicionar ou alterar um endpoint.

- A rota possui `tags`, `summary` e `security` de auth quando protegida.
- A rota protegida registra `verifyJWT`.
- Body, params e querystring usam schemas Zod.
- O controller faz parse explícito dos inputs usados fora da validação do Fastify.
- Registros do usuário são escopados por `userId`.
- Create retorna 201.
- Delete retorna 204 quando bem-sucedido.
- Caminhos de não encontrado, proibido, conflito e validação são testados quando relevante.
- Descrições Swagger evitam detalhes de implementação e secrets.
