---
name: operations-quality
description: Use ao alterar CI/CD, Dockerfile, docker-compose, scripts npm, health checks ou dependencias deste microservico.
---

# Qualidade Operacional

Mudancas operacionais devem ser seguras, reproduziveis e monitoraveis.

## Workflow

1. Leia `package.json` e verifique scripts de build, start e test.
2. Verifique Dockerfile: multi-stage build, usuario nao-root, porta 3005.
3. Verifique `docker-compose.yml` e dependencias de servico.
4. Confirme variaveis de ambiente documentadas e validadas.
5. Verifique endpoint `/health` e sua resposta esperada.
6. Execute `npm run build` e confirme ausencia de erros TypeScript.

## Regras Locais

- Port: 3005.
- Sem Redis neste servico (wealth-service e stateless).
- Sem workers ou filas.
- Dependencia externa: apenas PostgreSQL.
- Variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, CORS_ORIGIN, PORT.
- Health check deve verificar conectividade com o banco de dados.
- Build TypeScript deve ser livre de erros antes de qualquer deploy.
