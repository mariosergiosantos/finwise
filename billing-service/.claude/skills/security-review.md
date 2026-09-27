---
name: security-review
description: Use ao alterar autenticacao, autorizacao, variaveis de ambiente, secrets, rate limits ou logs neste microservico.
---

# Revisao de Seguranca

Revise a fronteira da requisicao: identidade, input, escopo de dados e logs.

## Workflow

1. Identifique rotas publicas vs. protegidas.
2. Verifique hooks de auth (`verifyJWT` ou `verifyServiceToken`).
3. Verifique validacao Zod em todas as entradas HTTP.
4. Verifique variaveis de ambiente criticas (JWT_SECRET >= 32 chars, INTERNAL_JWT_SECRET >= 32 chars).
5. Verifique logs: nenhum secret, token, senha ou PII pode aparecer nos logs.
6. Verifique rate limits em endpoints publicos.
7. Verifique que endpoints `/internal` e `/internal-admin` exigem um JWT interno valido (`verifyServiceToken`) e o `iss` esperado (`requireInternalIssuer`).
8. Adicione testes para caminhos de negacao: token invalido, ownership violado, plano invalido.

## Regras Locais

- JWT: validacao apenas (emissao e responsabilidade do auth-service).
- JWT interno (INTERNAL_JWT_SECRET, claims iss/aud/exp, verificado por verifyServiceToken): apenas para comunicacao interna entre microservicos.
- Erros de auth retornam 401; erros de authz retornam 403.
- Cupons e promocoes devem ter validacao de datas e limites de uso.
