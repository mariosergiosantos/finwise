---
name: operations-quality
description: Use ao alterar configuração de CI, build Docker, configuração Nginx, configuração Vite, scripts npm ou pipeline de deploy.
---

# Qualidade Operacional

Use ao trabalhar em:

- `.github/workflows/frontend.yml` — pipeline de CI.
- `Dockerfile` e `nginx.conf` — build multi-stage e servimento estático.
- `vite.config.ts` — configuração do bundler e servidor de desenvolvimento.
- `tsconfig.app.json` / `tsconfig.node.json` — configuração TypeScript.
- `package.json` — scripts e dependências.

## Regras Chave

- Workflow CI usa `working-directory: finwise-hub`; verifique os caminhos antes de alterar a configuração de CI.
- `nginx.conf` trata o roteamento de fallback SPA (`try_files`); não o quebre.
- `npm.cmd` é necessário no PowerShell; `npm` simples pode causar falhas de execution-policy.
- Servidor de desenvolvimento roda na porta 8080 (configurado em `vite.config.ts`).
- Modo strict do TypeScript está ativado em `tsconfig.app.json`; não o relaxe.
- Dívida de qualidade é rastreada em `.agents/project/current-state.md`.
- Ao alterar scripts ou configuração de testes, preserve o comando `npm.cmd run test:covarage` e a guarda mínima de `90%` em `statements` e `lines`.

## Referências

Carregue apenas o que a tarefa precisa:

- CI, Docker, Nginx, detalhes de deploy: `references/ci-and-build.md`
