---
name: security-review
description: Use ao alterar autenticacao de admin, roles, ADMIN_JWT_SECRET, Redis, rate limits, logs, CORS ou auditoria neste microservico.
---

# Revisao de Seguranca Administrativa

Revise identidade, roles, auditoria e controles de acesso.

## Workflow

1. Verifique que ADMIN_JWT_SECRET e diferente do JWT_SECRET dos usuarios finais.
2. Verifique roles em cada endpoint (SUPERADMIN vs. SUPPORT).
3. Verifique auditoria via `logAdminAction()` em operacoes de escrita.
4. Verifique CORS: apenas ADMIN_PORTAL_ORIGINS aceitos.
5. Valide todos os inputs com Zod.
6. Verifique logs: nenhum secret, token ou senha.
7. Verifique rate limiting em rotas de auth de admin.
8. Adicione testes para SUPPORT tentando operacao SUPERADMIN (403).

## Regras Locais

- ADMIN_JWT_SECRET: 8h de validade para tokens de admin.
- SUPERADMIN: acesso total.
- SUPPORT: acesso restrito, sem operacoes destrutivas.
- Toda operacao de escrita registrada em AdminAuditLog.
- Redis: refresh tokens de admin com TTL definido.
- Rate limit obrigatorio em `/admin/auth/login`.
