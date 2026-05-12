---
name: operations-quality
description: Use when changing CI configuration, Docker build, Nginx config, Vite config, npm scripts, or deployment pipeline.
---

# Operations Quality

Use when working on:

- `.github/workflows/frontend.yml` — CI pipeline.
- `Dockerfile` and `nginx.conf` — multi-stage build and static serving.
- `vite.config.ts` — bundler and dev server config.
- `tsconfig.app.json` / `tsconfig.node.json` — TypeScript config.
- `package.json` — scripts and dependencies.

## Key Rules

- CI workflow uses `working-directory: finwise-hub`; verify paths before changing CI config.
- `nginx.conf` handles SPA fallback routing (`try_files`); do not break it.
- `npm.cmd` is required in PowerShell; plain `npm` may trigger execution-policy failures.
- Dev server runs on port 8080 (configured in `vite.config.ts`).
- TypeScript strict mode is on in `tsconfig.app.json`; do not relax it.
- Quality debt is tracked in `.agents/project/current-state.md`.

## References

Load only what the task needs:

- CI, Docker, Nginx, deployment details: `references/ci-and-build.md`
