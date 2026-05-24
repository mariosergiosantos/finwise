---
name: project-governance
description: Use ao atualizar memoria do projeto, decisoes ADR ou RFC, roadmap, AGENTS.md, CLAUDE.md, estrutura .claude, migracao de contexto ou documentacao de governanca de arquitetura.
---

# Governanca do Projeto

Mantenha a memoria duradoura do projeto concisa, atualizada e facil de rotear.

## Workflow

1. Verifique `CLAUDE.md` e `AGENTS.md` quanto ao impacto no roteamento.
2. Leia apenas os arquivos relevantes em `.agents/project/`.
3. Atualize skills em `.claude/skills/` quando a orientacao for procedural.
4. Atualize commands em `.claude/commands/` quando a orientacao for uma revisao repetivel.
5. Atualize agentes em `.claude/agents/` quando a orientacao for um papel especialista.
6. Atualize `.agents/project/` quando a orientacao for estado do projeto, roadmap ou principio de arquitetura.
7. Roteie informacoes duradouras de acordo com a politica de contexto.
8. Ao documentar novas regras de engenharia, centralize a regra e evite texto duplicado sem valor operacional.

## Referencias Obrigatorias

- Leia `.claude/skills/project-governance/context-layout.md` ao alterar a estrutura de contexto ou os pontos de entrada.
- Leia `.claude/skills/project-governance/entry-points.md` ao alterar `CLAUDE.md` ou `AGENTS.md`.
- Leia `.claude/skills/project-governance/governance-triggers.md` para decidir onde persistir conhecimento novo.
- Leia `.agents/project/context-policy.md` ao alterar a politica de layout de contexto.
- Leia `.agents/project/architecture-principles.md` para decisoes de arquitetura.
- Leia `.agents/project/decisions.md` para decisoes aceitas do projeto.
- Leia `.agents/project/current-state.md` para o estado atual do projeto.
- Leia `.agents/project/roadmap.md` para mudancas de divida tecnica e roadmap.
