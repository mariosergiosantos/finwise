---
description: Revisao pre-commit. Execute antes de finalizar ou commitar mudancas neste microservico.
allowed-tools: Read, Glob, Grep
---

Antes de commitar, confirme:

- O comportamento implementado corresponde ao requisito original?
- Todas as chamadas de IA passam por `aiAdapter.generate` (sem chamadas diretas a gemini.ts ou lmstudio.ts)?
- JSON retornado pela IA e validado com Zod antes de ser usado?
- Feature gates estao verificados antes de chamadas de IA e uploads?
- Dados do usuario estao escopados por `userId` em todas as queries?
- Nenhum log registra prompts de IA brutos, conteudo de arquivos ou tokens JWT?
- Variaveis de ambiente novas estao validadas em `src/config/env.ts`?
- Testes cobrem os caminhos de negacao (feature gate negado, IA falha, arquivo invalido)?
- `npm test` passa sem erros?
- `npm run build` compila sem erros de TypeScript?
- `npm run test:coverage` confirma 90% de cobertura global (para nova funcionalidade)?
- Ha migracao Prisma pendente? `npx prisma generate` foi executado?
