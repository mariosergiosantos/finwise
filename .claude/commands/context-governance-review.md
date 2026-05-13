---
description: Revisão de governança de contexto — execute ao alterar agentes, commands, CLAUDE.md ou documentação de projeto.
allowed-tools: Read, Glob, Grep
---

Revise a mudança de contexto de agente verificando:

- O contexto padrão permanece pequeno (CLAUDE.md conciso).
- Orientações procedurais e workflows ficam nos agentes em `.claude/agents/`.
- Slash commands de revisão repetível ficam em `.claude/commands/`.
- Estado duradouro do projeto fica em `.agents/project/`.
- Referências técnicas detalhadas ficam em `.agents/skills/*/references/`.
- `CLAUDE.md` roteia para agentes em vez de duplicar instruções.
- Código-fonte prevalece sobre documentação desatualizada quando há conflito.
