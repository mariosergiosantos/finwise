---
description: Revisao pre-commit. Execute antes de finalizar ou commitar qualquer mudanca.
allowed-tools: Read, Glob, Grep, Bash
---

Antes de commitar, confirme:

- `npm run build` passa sem erros TypeScript?
- `npm test` passa sem falhas?
- `npm run test:coverage` confirma cobertura >= 90%?
- Todas as operacoes de escrita chamam `logAdminAction()`?
- Operacoes destrutivas verificam role SUPERADMIN antes de executar?
- Todos os inputs de rota sao validados com Zod?
- Nenhum log expoe senha, token ou dado sensivel?
- Variaveis de ambiente usadas estao declaradas em `src/config/env.ts`?
- ADMIN_JWT_SECRET nao e o mesmo que JWT_SECRET dos outros servicos?
- Testes cobrem: SUPPORT tentando SUPERADMIN (403), token invalido (401)?
