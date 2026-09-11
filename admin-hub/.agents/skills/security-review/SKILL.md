---
name: security-review
description: Use ao alterar auth de admin, tokens, localStorage, RoleGate ou variaveis de ambiente no admin-hub.
---

# Revisao de Seguranca - Admin Hub

Revise auth de admin, tokens e controles de acesso.

## Workflow

1. Verifique que `api.ts` injeta `admin-token` em todas as requisicoes.
2. Verifique que falha no refresh dispara `auth:logout` e limpa `admin-token` e `admin-refresh-token` do localStorage.
3. Verifique que RoleGate oculta UI de SUPERADMIN para SUPPORT.
4. Verifique que `VITE_ADMIN_API_URL` e a unica variavel de ambiente publica.
5. Nunca commitar `.env` com valores reais.

## Regras Locais

- `admin-token`: access token de admin.
- `admin-refresh-token`: refresh token de admin.
- `RoleGate` oculta UI; admin-service valida role real.
- Autorizacao de negocio pertence ao backend.
