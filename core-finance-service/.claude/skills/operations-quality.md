---
name: operations-quality
description: Use ao alterar Dockerfile, docker-compose, scripts npm, health checks ou dependencias neste microservico.
---

# Qualidade Operacional

Mudancas operacionais devem manter confiabilidade e seguranca de build.

## Workflow

1. Verifique Dockerfile: multi-stage build, versao fixa do Node.
2. Verifique variaveis obrigatorias: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, GEMINI_API_KEY.
3. Verifique variaveis opcionais com defaults: LMSTUDIO_BASE_URL, LMSTUDIO_MODEL, AI_PROVIDERS.
4. Confirme que `npm run build` e `npm test` passam.
5. Verifique health check em `GET /health`.
6. Port padrao: 3002.

## Regras Locais

- Dockerfile: multi-stage build (build + producao), usuario nao-root, versao LTS fixa do Node.
- Health check: `GET /health` retorna 200 com status do banco e Redis.
- Variaveis opcionais com defaults documentados no docker-compose.example.
- Scripts npm: nao adicione efeitos colaterais nao documentados em `postinstall` ou similares.
- Atualizacoes de dependencias criticas (Prisma, Fastify, Zod): verifique changelogs antes de aplicar.
