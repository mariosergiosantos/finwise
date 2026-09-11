---
description: Revisao de feature. Execute ao adicionar nova feature ou dominio no admin-hub.
---

Revise a nova feature:

- Existe um hook de dominio dedicado (`use<Domain>.tsx`)?
- O hook usa TanStack Query com query key correta (inclui `admin?.id`)?
- A mutation invalida as query keys afetadas no sucesso?
- A pagina usa `AdminShell` como wrapper de layout?
- Estados de loading e error estao tratados?
- Acoes destrutivas tem dialogo de confirmacao?
- RoleGate e usado onde necessario?
- Existe smoke test cobrindo renderizacao e interacao critica?
- A cobertura global continua em 90%+?
