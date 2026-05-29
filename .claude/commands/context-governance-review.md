---
description: Revisao de governanca de contexto. Execute ao alterar agentes, commands, skills ou documentacao de arquitetura.
allowed-tools: Read, Glob, Grep
---

Revise a mudanca de governanca:

- O CLAUDE.md e AGENTS.md estao consistentes entre si?
- A tabela de agentes no CLAUDE.md reflete os arquivos em `.claude/agents/`?
- A secao de skills no CLAUDE.md reflete os arquivos em `.claude/skills/`?
- A tabela de commands no CLAUDE.md reflete os arquivos em `.claude/commands/`?
- O novo agente ou skill tem descricao clara de quando acionar?
- A documentacao reflete o que o codigo realmente faz (sem ficcao)?
- A decisao critica de separacao (admin_db, ADMIN_JWT_SECRET) esta documentada?
- Decisoes arquiteturais relevantes foram registradas em `.agents/project/`?
