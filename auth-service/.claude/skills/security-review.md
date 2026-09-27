---
name: security-review
description: Use ao alterar autenticacao, autorizacao, variaveis de ambiente, secrets, JWT, refresh tokens, rate limits ou logs neste microservico.
---

# Revisao de Seguranca

Revise a fronteira da requisicao: identidade, input, escopo de dados e logs.

## Workflow

1. Identifique rotas publicas vs. protegidas.
2. Verifique hooks de auth (`verifyJWT` ou `verifyServiceToken`).
3. Verifique validacao Zod em todas as entradas HTTP.
4. Verifique variaveis de ambiente criticas (JWT_SECRET >= 32 chars, INTERNAL_JWT_SECRET >= 32 chars).
5. Verifique logs: nenhum secret, token, senha ou PII pode aparecer nos logs.
6. Verifique rate limits em endpoints publicos e de auth.
7. Verifique expiracao e rotacao de tokens JWT (15 min) e refresh tokens.
8. Adicione testes para caminhos de negacao: token expirado, token invalido, usuario deletado.

## Regras Locais

- JWT: access token 15 minutos, refresh token com rotacao.
- Refresh tokens: armazenados como hash no banco, nunca em texto plano.
- JWT interno (INTERNAL_JWT_SECRET, claims iss/aud/exp, verificado por verifyServiceToken): apenas para comunicacao interna entre microservicos.
- Erros de auth retornam 401; erros de authz retornam 403.
