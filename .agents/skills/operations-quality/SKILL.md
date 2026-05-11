---
name: operations-quality
description: Use when changing CI/CD, Docker, docker-compose, health checks, metrics, logging infrastructure, dependency audit, Node versions, npm scripts, or operational readiness.
---

# Operations Quality

Operational changes must be reproducible, observable, and safe by default.

## Workflow

1. Inspect `package.json`, Docker files, CI workflow, and relevant app plugin setup.
2. Keep local dev and CI commands aligned.
3. Check env vars required by build, tests, runtime, Prisma, Redis, and AI.
4. Preserve `/health`, `/metrics`, and structured logging behavior.
5. Add tests for behavior that can be verified with `app.inject()`.
6. Run `npm run build` and the narrowest relevant test command.

## Required References

- Read `references/ci-docker.md` for CI and container changes.
- Read `references/observability.md` for health, metrics, and logging changes.
- Read `references/dependencies.md` for package and audit changes.
