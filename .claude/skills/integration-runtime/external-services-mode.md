# Modo External Services

Quando `INTEGRATION_EXTERNAL_SERVICES=true`:

- `startIntegrationRuntime()` exige `DATABASE_URL`, `REDIS_URL` e `OLLAMA_HOST`;
- o helper roda `prisma migrate deploy`;
- o helper registra o stub do WireMock;
- o app e o Prisma sao importados so depois do ambiente estar pronto.

Checklist:

- preserve a ordem: env -> migrations -> WireMock -> import do app;
- se o bootstrap mudar, mantenha o mesmo contrato para execucao externa e local;
- em Windows, prefira `npx.cmd` no caminho de migracao.
