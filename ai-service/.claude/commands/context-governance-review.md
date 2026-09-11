---
description: Revisao de governanca de contexto. Execute ao alterar agentes, commands, skills ou documentacao de governanca.
allowed-tools: Read, Glob, Grep
---

Revise a mudanca de governanca:

- CLAUDE.md e AGENTS.md permanecem pequenos e focados em roteamento?
- Detalhes proceduais foram movidos para `.claude/skills/` em vez de ficarem no CLAUDE.md?
- O agente ou skill novo tem responsabilidade clara e nao sobreposicao com existentes?
- O command novo representa uma revisao repetivel com checklist definido?
- Decisoes arquiteturais nao-obvias foram registradas em `.agents/project/decisions.md`?
- O roteamento de skills em CLAUDE.md e AGENTS.md esta atualizado?
- A tabela de agentes em CLAUDE.md e AGENTS.md esta atualizada?
- A tabela de slash commands em CLAUDE.md e AGENTS.md esta atualizada?
- A skill `redis-streams-worker.md` esta atualizada para refletir o padrao atual de workers?
