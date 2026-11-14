---
description: Revisao de mudanca operacional. Execute ao alterar CI, Docker, scripts npm ou dependencias neste microservico.
allowed-tools: Read, Glob, Grep
---

Revise a mudanca operacional:

- O Dockerfile usa multi-stage build e versao fixa do Node LTS?
- O container roda com usuario nao-root?
- Todas as variaveis obrigatorias estao documentadas: DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, GEMINI_API_KEY?
- Variaveis opcionais (LMSTUDIO_BASE_URL, LMSTUDIO_MODEL, AI_PROVIDERS) tem defaults adequados?
- A porta e configurada via variavel PORT (sem porta fixa hardcoded)?
- O health check `GET /health` responde com status do banco, Redis e workers?
- Workers sao inicializados e encerrados corretamente em `server.ts`?
- `npm run build` passa sem erros apos a mudanca?
- `npm test` passa sem erros apos a mudanca?
- Scripts npm novos ou alterados tem efeitos colaterais documentados?
- Atualizacoes de dependencias criticas foram verificadas no changelog?
