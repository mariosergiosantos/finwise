---
description: Revisao pre-commit. Execute antes de finalizar ou commitar qualquer mudanca.
allowed-tools: Read, Glob, Grep, Bash
---

Antes de commitar, confirme:

- `npm run build` passa sem erros TypeScript?
- `npm test` passa sem falhas?
- `npm run test:coverage` confirma cobertura >= 90%?
- Todos os inputs de rota sao validados com Zod?
- Dados do usuario estao escopados por `userId` em leituras, atualizacoes e exclusoes?
- Nenhum log expoe senha, JWT ou dado sensivel?
- Variaveis de ambiente usadas estao declaradas em `src/config/env.ts`?
- Controllers estao finos (sem logica de negocio complexa)?
- Caminhos de negacao estao cobertos por testes?
