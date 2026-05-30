---
description: Revisao de seguranca. Execute ao fazer mudancas sensiveis em auth ou dados do admin-hub.
---

Revise a mudanca de seguranca:

- `api.ts` injeta `admin-token` em todas as requisicoes?
- Falha no refresh dispara `auth:logout` e limpa localStorage?
- RoleGate oculta UI de funcionalidades SUPERADMIN para SUPPORT?
- Nenhum secret aparece em variaveis `VITE_`?
- `VITE_ADMIN_API_URL` e a unica variavel de ambiente publica?
- Nenhum `.env` real foi incluido no commit?
