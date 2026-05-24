# Estado Atual

Estado duravel e operacional do backend:

- A camada procedural canonica do repositorio vive em `.claude/skills/`, `.claude/commands/` e `.claude/agents/`.
- `AGENTS.md` e `CLAUDE.md` sao entrypoints finos e devem permanecer alinhados.
- `.agents/project/` armazena principios, decisoes, estado atual e roadmap.
- Novos desenvolvimentos devem seguir Clean Code e SOLID de forma pragmatica.
- Nova funcionalidade so fecha quando a suite relevante passa e `npm run test:coverage` confirma a meta global de 90%.
