---
description: Revisao de mudanca operacional. Execute ao alterar CI, Docker, scripts ou dependencias.
allowed-tools: Bash, Read, Glob, Grep
---

Revise a mudanca operacional:

- O Dockerfile usa multi-stage build e versao fixa do Node?
- O docker-compose define todas as variaveis obrigatorias?
- Os scripts npm (`dev`, `build`, `start`, `test`) continuam funcionando?
- O health check em `GET /health` responde corretamente?
- A porta 3003 esta configurada corretamente no docker-compose?
- Atualizacoes de dependencias foram verificadas quanto a breaking changes?
- `npm run build` e `npm test` passam apos as mudancas?
