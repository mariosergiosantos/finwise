---
description: Revisao de runtime de integracao. Execute ao alterar a suite real de integracao, helpers de containers, WireMock, Redis ou o fluxo oficial com Podman.
allowed-tools: Read, Glob, Grep
---

Revise o runtime de integracao verificando:

- O fluxo oficial continua sendo `scripts/test-integration-podman.sh` com Postgres, Redis e WireMock.
- `INTEGRATION_EXTERNAL_SERVICES=true` continua exigindo `DATABASE_URL`, `REDIS_URL` e `OLLAMA_HOST`.
- Migrations rodam antes do import do app no helper de containers.
- A suite real nao mocka Prisma.
- Redis, auth lifecycle, ownership, analytics e IA stubada continuam cobertos quando fizerem parte da mudanca.
- Mudancas no bootstrap permanecem compativeis com Windows e com `npm.cmd` ou `npx.cmd` quando necessario.
