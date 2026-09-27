---
name: operations-quality
description: Use ao alterar Dockerfile, docker-compose, scripts npm, health checks, metricas ou dependencias neste microservico.
---

# Qualidade Operacional

Mudancas operacionais devem manter confiabilidade e seguranca de build.

## Workflow

1. Verifique Dockerfile: multi-stage build, usuario nao-root, versao fixa do Node.
2. Verifique variaveis de ambiente obrigatorias no docker-compose.
3. Verifique scripts npm: `dev`, `build`, `start`, `test`, `test:coverage`.
4. Verifique health check em `GET /health`.
5. Verifique atualizacoes de dependencias criticas (Fastify, Prisma, Node).
6. Confirme que `npm run build` e `npm test` passam apos mudancas.

## Regras Locais

- Port padrao: 3001.
- Rede Docker: `finwise_net` (externa).
- Variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL.
