---
name: security-review
description: Use ao alterar autenticacao, autorizacao, variaveis de ambiente, rate limits ou logs neste microservico.
---

# Revisao de Seguranca

Revise identidade, input, escopo de dados e logs.

## Workflow

1. Identifique rotas publicas e protegidas.
2. Verifique hooks de auth em cada rota (`verifyJWT`, `verifyServiceToken`).
3. Valide todos os inputs com Zod na fronteira da rota.
4. Verifique variaveis de ambiente em `src/config/env.ts`.
5. Verifique logs: nenhum secret, JWT ou senha.
6. Verifique escopo de dados por `userId` em todas as queries.

## Regras Locais

- Variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, CORS_ORIGIN, PORT.
- Rotas protegidas: `addHook('onRequest', verifyJWT)`.
- Endpoints internos: `addHook('onRequest', verifyServiceToken)`.
- Erros retornam mensagem concisa; stack trace apenas fora de producao.
- CORS configurado via CORS_ORIGIN.
