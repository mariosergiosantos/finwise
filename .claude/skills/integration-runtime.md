---
name: integration-runtime
description: Use ao alterar a suite real de integracao, `scripts/test-integration-podman.sh`, `src/test/integration`, helpers de containers, WireMock, Postgres, Redis ou o contrato de runtime com `INTEGRATION_EXTERNAL_SERVICES`.
---

# Runtime de Integracao

Este workflow valida o backend contra Postgres, Redis e IA stubada em vez de depender apenas de mocks.

## Workflow

1. Inspecione `scripts/test-integration-podman.sh`, `jest.integration.config.js` e `src/test/integration/helpers/containers.ts`.
2. Preserve o caminho oficial com Podman, portas dinamicas e WireMock.
3. Se mudar bootstrap de runtime, mantenha o contrato de `INTEGRATION_EXTERNAL_SERVICES=true`.
4. Rode migracoes reais antes de subir o app da suite.
5. Valide Redis, auth lifecycle, ownership, analytics e IA stubada no menor conjunto relevante de testes de integracao.
6. Nao use mocks de Prisma na suite real de integracao.
7. Se o fluxo mudar no Windows, mantenha `npm.cmd` e wrappers compativeis com politica de execucao local.

## Referencias Obrigatorias

- Leia `.claude/skills/integration-runtime/podman-runtime.md` para o fluxo oficial com Podman.
- Leia `.claude/skills/integration-runtime/external-services-mode.md` para o contrato de `INTEGRATION_EXTERNAL_SERVICES`.
- Leia `.claude/skills/integration-runtime/runtime-assertions.md` para o conjunto de comportamentos que a suite real ja cobre.
