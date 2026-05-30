---
description: Checklist de pre-implementation. Execute antes de editar qualquer codigo no admin-hub.
---

Antes de codar, confirme:

- O SKILL.md relevante em `.agents/skills/` foi lido.
- Existe uma pagina ou hook maduro similar para usar como referencia.
- A fronteira da mudanca esta clara: hook, pagina, componente ou `api.ts`.
- Query keys incluem `admin?.id` para dados autenticados.
- RoleGate sera usado para restricoes de UI por role (SUPERADMIN vs. SUPPORT).
- O menor conjunto de testes necessario para manter 90% de cobertura foi identificado.
- Se a mudanca alterar governanca ou arquitetura, os arquivos de contexto a atualizar estao mapeados.
