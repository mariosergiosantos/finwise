---
description: Revisao de mudanca operacional. Execute ao alterar CI/CD, Dockerfile, docker-compose, scripts npm ou dependencias.
allowed-tools: Read, Glob, Grep, Bash
---

Revise a mudanca operacional:

- O `npm run build` passa sem erros?
- O Dockerfile usa multi-stage build e usuario nao-root?
- A porta 3005 esta corretamente exposta?
- As variaveis de ambiente obrigatorias estao documentadas (DATABASE_URL, JWT_SECRET, INTERNAL_JWT_SECRET, CORS_ORIGIN, PORT)?
- O endpoint `/health` responde corretamente?
- Dependencias novas foram auditadas (`npm audit`)?
- O docker-compose reflete as dependencias reais (apenas PostgreSQL)?
- Nao ha Redis ou workers sendo adicionados indevidamente?
