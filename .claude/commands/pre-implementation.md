---
description: Revisao pre-implementacao. Execute antes de desenhar ou iniciar qualquer mudanca de codigo.
allowed-tools: Read, Glob, Grep
---

Antes de implementar, verifique:

- Qual e o escopo exato da mudanca? Rota, controller, service ou schema Prisma?
- Ha um modulo maduro similar para usar como referencia?
- A mudanca envolve calculos financeiros (investimentos, financiamentos)?
- Quais schemas Zod precisam ser criados ou atualizados?
- Os dados do usuario serao escopados por `userId`?
- Quais caminhos de negacao precisam de testes (ownership, enum invalido, status invalido)?
- A mudanca requer alteracao no schema Prisma? Se sim, acione `data-prisma-reviewer`.
- A cobertura atual e >= 90%? Execute `npm run test:coverage` para verificar.
