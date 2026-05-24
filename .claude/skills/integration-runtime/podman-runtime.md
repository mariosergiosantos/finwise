# Podman Runtime Oficial

Fluxo oficial deste repositorio:

- subir Postgres, Redis e WireMock com `podman run`;
- descobrir portas dinamicas;
- exportar `DATABASE_URL`, `REDIS_URL`, `OLLAMA_HOST`, `AI_PROVIDERS=ollama` e `INTEGRATION_EXTERNAL_SERVICES=true`;
- rodar `npm.cmd run test:integration -- --runInBand` ou a variante com cobertura.

Checklist:

- mantenha cleanup com `trap` e nomes unicos de container;
- nao fixe portas locais quando o script ja resolve o mapeamento dinamico;
- se mudar argumentos ou variaveis do script, atualize `docs/integration-tests.md`.
