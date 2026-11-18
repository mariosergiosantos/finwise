---
name: ops-quality
description: Use ao alterar Dockerfile, docker-compose, Nginx/gateway, CI/CD em .github/workflows, scripts npm, variáveis de ambiente, health checks ou dependências críticas de qualquer projeto do monorepo.
---

# Qualidade operacional

Leia `docs/ci-cd.md` (pipeline) e `docs/stack-runtime.md` (stack local) antes de mexer.

## Regras do pipeline

- O CI roda só os projetos afetados pelo PR; o CD constrói a imagem uma vez e promove a mesma tag.
- Migrations são aditivas (skill `prisma-safe-change`): o rollback reverte imagem, não banco.
- Action de terceiro é pinada por SHA; o próprio pipeline recusa tag ou branch.

## Checklist de mudança operacional

- Dockerfile multi-stage, Node em versão fixa, usuário não-root, sem devDependencies na imagem final.
- Variável nova validada em `src/config/env.ts`, listada no `.env.example` (sem valor real) e no compose.
- `GET /health` responde 200 com o estado das dependências do serviço (o notification-service não
  depende do SMTP para responder).
- Rota nova no gateway: `docker/nginx/api-routes.conf` (serve dev e prod). Rota sem dono devolve 404 JSON.
- Script npm novo não tem efeito colateral escondido (`postinstall` etc.).
- Atualização de Fastify, Prisma, Zod ou Node: leia o changelog antes.
- `npm run build` e `npm test` passam depois da mudança.

## Portas e dependências

| Projeto | Porta | Dependências |
|---|---|---|
| auth-service | 3001 | Postgres, Redis |
| core-finance-service | 3002 | Postgres, Redis, IA |
| billing-service | 3003 | Postgres, Redis |
| ai-service | 3004 | Postgres, Redis, IA |
| wealth-service | 3005 | Postgres, Redis |
| notification-service | 3006 | Postgres, Redis, SMTP |
| admin-service | 4001 | Postgres (`admin_db`), Redis |
| gateway Nginx | 9000 | rede `finwise_net` |
| finwise-hub | 8080 | gateway |
| admin-hub | 8081 | admin-service |

## Stack local

- `npm run dev` no host não passa pelo gateway (502). Para ponta a ponta, suba os serviços em
  container com `podman compose` (nunca `docker-compose`): `./scripts/start-stack.sh --build`.
- Tropeços conhecidos (chaves internas exportadas com prefixo, VM do Podman, DNAT antigo no :9000,
  migrations manuais) estão em `docs/stack-runtime.md`.

## Frontends

- `npm.cmd` no PowerShell (execution policy).
- `nginx.conf` do hub faz o fallback de SPA. No finwise-hub, rota nova também entra no `map $app_route`
  e em `APP_ROUTE_PATHS` (`src/seo/public-pages.ts`), senão F5 dá 404.
- TypeScript strict fica ligado.
- Detalhes do finwise-hub: `references/finwise-hub-ci-and-build.md`.
