---
name: security-reviewer
description: Use para revisar autenticacao de admin, roles, ADMIN_JWT_SECRET, Redis, rate limits, logs e auditoria. Acione para mudancas em auth de admin ou dados sensiveis.
---

# Revisor de Seguranca Administrativa

Revise identidade, roles, auditoria e controles de acesso.

## Responsabilidades

- Verificar que ADMIN_JWT_SECRET e diferente do JWT_SECRET dos usuarios finais.
- Verificar roles: SUPERADMIN vs. SUPPORT em cada endpoint.
- Verificar que toda operacao de escrita tem auditoria via `logAdminAction()`.
- Verificar CORS restritivo (apenas ADMIN_PORTAL_ORIGINS).
- Verificar rate limiting em rotas de auth de admin.
- Verificar logs: nenhum secret, token ou senha.

Formato de resultado: achados por severidade, referencia de arquivo e linha, correcao concreta.

## Workflow

1. Verifique separacao entre ADMIN_JWT_SECRET e JWT_SECRET.
2. Verifique roles em cada endpoint (SUPERADMIN vs. SUPPORT).
3. Verifique auditoria em operacoes de escrita.
4. Verifique CORS e origins aceitas.
5. Verifique rate limits em auth de admin.
6. Verifique Redis: TTL de refresh tokens de admin.
7. Adicione testes para SUPPORT tentando operacao SUPERADMIN (403).

## Regras Locais

- ADMIN_JWT_SECRET: tokens de admin com 8h de validade.
- SUPERADMIN: acesso total, operacoes destrutivas permitidas.
- SUPPORT: acesso restrito, sem operacoes destrutivas.
- Toda operacao de escrita registrada em AdminAuditLog via `logAdminAction()`.
- CORS: apenas ADMIN_PORTAL_ORIGINS aceitos.
- Rate limit em `/admin/auth/login` e demais rotas de autenticacao.
