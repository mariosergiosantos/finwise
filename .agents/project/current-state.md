# Estado Atual

Estado duravel e operacional do backend:

- A camada procedural canonica do repositorio vive em `.claude/skills/`, `.claude/commands/` e `.claude/agents/`.
- `AGENTS.md` e `CLAUDE.md` sao entrypoints finos e devem permanecer alinhados.
- `.agents/project/` armazena principios, decisoes, estado atual e roadmap.
- O guidance procedural agora cobre privacidade LGPD, runtime real de integracao e o pipeline de cache da categorizacao transacional.
- `scripts/agent-health.cmd` e o verificador Windows-safe para drift de contexto, referencias antigas e arquivos obrigatorios da camada de guidance.
- Novos desenvolvimentos devem seguir Clean Code e SOLID de forma pragmatica.
- Nova funcionalidade so fecha quando a suite relevante passa e `npm run test:coverage` confirma a meta global de 90%.
- O backend expoe o dominio de subscriptions no trunk principal: planos FREE/PRO/FAMILY, trial de 7 dias, grupos familiares e gates de feature por rota (middleware `check-feature.ts`).
- Rotas publicas de assinatura: GET /plans, GET /subscriptions/me, POST /subscriptions/trial, POST /subscriptions/family/*.
- Gates de feature retornam 402 quando a feature nao pertence ao plano efetivo do usuario.
- A politica `npm run test:coverage` cobre apenas testes unitarios (integrations excluidas por `testPathIgnorePatterns`).
