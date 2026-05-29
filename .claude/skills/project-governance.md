---
name: project-governance
description: Use ao alterar CLAUDE.md, AGENTS.md, layout de contexto, decisoes arquiteturais ou roadmap deste microservico.
---

# Governanca do Projeto

Mantenha a camada de contexto pequena e atual.

## Workflow

1. Leia CLAUDE.md para entender o estado atual do projeto.
2. Identifique o que esta desatualizado.
3. Atualize apenas o necessario (nao adicione secoes desnecessarias).
4. Registre decisoes nao-obvias em `.agents/project/decisions.md`.
5. Atualize o estado atual em `.agents/project/current-state.md` se relevante.

## Regras

- CLAUDE.md e AGENTS.md devem permanecer pequenos (orientacoes, nao documentacao).
- Skills cobrem workflows recorrentes.
- Commands cobrem checklists repetiveis.
- Agents cobrem papeis especialistas.
- Decisoes arquiteturais ficam em `.agents/project/`.
