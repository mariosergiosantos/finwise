---
name: operations-quality
description: Use ao alterar CI/CD, Dockerfile, docker-compose, scripts npm, health checks ou dependencias deste microservico.
---

# Qualidade Operacional

Mudancas operacionais devem ser seguras, reproduziveis e monitoraveis.

## Workflow

1. Leia `package.json` e verifique scripts de build, start e test.
2. Verifique Dockerfile: multi-stage build, usuario nao-root, porta 3004.
3. Verifique `docker-compose.yml` e dependencias de servico (PostgreSQL + Redis).
4. Confirme variaveis de ambiente documentadas e validadas.
5. Verifique endpoint `/health` e sua resposta esperada.
6. Execute `npm run build` e confirme ausencia de erros TypeScript.

## Regras Locais

- Port: 3004.
- Dependencias externas: PostgreSQL (admin_db separado) e Redis.
- Variaveis obrigatorias: DATABASE_URL, ADMIN_JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, BILLING_SERVICE_URL, AUTH_SERVICE_URL, ADMIN_PORTAL_ORIGINS, PORT.
- Health check deve verificar conectividade com PostgreSQL e Redis.
- ADMIN_JWT_SECRET nunca deve ser igual ao JWT_SECRET dos outros servicos.
- Build TypeScript deve ser livre de erros antes de qualquer deploy.
