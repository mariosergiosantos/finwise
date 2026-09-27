---
description: Revisao de mudanca operacional. Execute ao alterar CI/CD, Dockerfile, docker-compose, scripts npm ou dependencias.
allowed-tools: Read, Glob, Grep, Bash
---

Revise a mudanca operacional:

- O `npm run build` passa sem erros?
- O Dockerfile usa multi-stage build e usuario nao-root?
- A porta 3004 esta corretamente exposta?
- As variaveis de ambiente obrigatorias estao documentadas (DATABASE_URL, ADMIN_JWT_SECRET, INTERNAL_JWT_SECRET, REDIS_URL, BILLING_SERVICE_URL, AUTH_SERVICE_URL, ADMIN_PORTAL_ORIGINS, PORT)?
- O endpoint `/health` responde corretamente verificando PostgreSQL e Redis?
- Dependencias novas foram auditadas (`npm audit`)?
- O docker-compose reflete as dependencias reais (PostgreSQL + Redis)?
- ADMIN_JWT_SECRET esta configurado como secret separado do JWT_SECRET dos outros servicos?
