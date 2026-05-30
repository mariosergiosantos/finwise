---
name: operations-quality
description: Use ao alterar Dockerfile, docker-compose, Nginx, Vite, npm ou pipeline de build no admin-hub.
---

# Qualidade Operacional - Admin Hub

Mudancas operacionais devem manter confiabilidade e seguranca de build.

## Workflow

1. Verifique Dockerfile: multi-stage (Node build -> Nginx serve).
2. Verifique nginx.conf: SPA routing (`try_files $uri $uri/ /index.html`), cache de assets.
3. Verifique variaveis de build (VITE_ADMIN_API_URL como build arg se necessario).
4. Confirme que `npm.cmd run build` e `npm.cmd run test` passam.
5. Port padrao: 8081.

## Regras Locais

- Build: `vite build` gera `dist/`.
- Serve: Nginx na porta 80 do container.
- SPA: todas as rotas redirecionam para `index.html`.
