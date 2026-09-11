---
description: Revisao de governanca de contexto. Execute ao alterar agentes, commands, skills, AGENTS.md, CLAUDE.md ou documentacao de projeto.
allowed-tools: Read, Glob, Grep
---

Revise a mudanca de contexto de agente verificando:

- O contexto padrao permanece pequeno em `CLAUDE.md` e `AGENTS.md`.
- Orientacoes procedurais e workflows ficam em `.claude/skills/`.
- Revisoes repetiveis ficam em `.claude/commands/`.
- Papeis especialistas ficam em `.claude/agents/`.
- Estado duradouro do projeto fica em `.agents/project/`.
- `CLAUDE.md` e `AGENTS.md` permanecem alinhados.
- Regras novas de engenharia, como Clean Code e SOLID, foram centralizadas na camada correta e sem duplicacao textual desnecessaria.
- Codigo-fonte prevalece sobre documentacao desatualizada quando ha conflito.
