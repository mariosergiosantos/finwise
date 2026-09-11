---
description: Revisao pre-implementacao. Execute antes de desenhar ou iniciar qualquer mudanca de codigo.
allowed-tools: Read, Glob, Grep
---

Antes de implementar, verifique:

- Qual e o escopo exato da mudanca? Rota, controller, service ou schema Prisma?
- Ha um modulo maduro similar para usar como referencia?
- Qual role e necessario para esta operacao: SUPERADMIN ou SUPPORT?
- A operacao de escrita tem auditoria via `logAdminAction()`?
- Quais schemas Zod precisam ser criados ou atualizados?
- A mudanca envolve comunicacao com billing-service ou auth-service?
- Quais caminhos de negacao precisam de testes (SUPPORT vs. SUPERADMIN, token invalido)?
- A mudanca requer alteracao no schema Prisma? Se sim, acione `data-prisma-reviewer`.
- A cobertura atual e >= 90%? Execute `npm run test:coverage` para verificar.
