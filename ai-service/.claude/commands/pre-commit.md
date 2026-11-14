---
description: Revisao pre-commit. Execute antes de finalizar ou commitar mudancas neste microservico.
allowed-tools: Read, Glob, Grep
---

Antes de commitar, confirme:

- O comportamento implementado corresponde ao requisito original?
- Todas as chamadas de IA passam por `aiAdapter.generate` (sem chamadas diretas a gemini.ts ou lmstudio.ts)?
- JSON retornado pela IA e validado com Zod antes de ser usado?
- Cache em camadas e consultado antes de chamar IA?
- Workers fazem XACK somente apos processamento e persistencia bem-sucedidos?
- Endpoints internos usam `verifyServiceToken` (nunca JWT de usuario)?
- Nenhum log registra prompts de IA brutos, respostas completas de IA ou o JWT interno?
- Variaveis de ambiente novas estao validadas em `src/config/env.ts`?
- Testes cobrem os caminhos de negacao (IA falha, JSON invalido, Redis down, service token incorreto)?
- `npm test` passa sem erros?
- `npm run build` compila sem erros de TypeScript?
- `npm run test:coverage` confirma 90% de cobertura global (para nova funcionalidade)?
- Ha migracao Prisma pendente? `npx prisma generate` foi executado?
