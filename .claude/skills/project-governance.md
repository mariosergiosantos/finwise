---
name: project-governance
description: Use ao atualizar memória do projeto, decisões ADR/RFC, roadmap, AGENTS.md, estrutura .agents, migração de contexto ou documentação de governança de arquitetura.
---

# Governança do Projeto

Mantenha a memória duradoura do projeto concisa, atualizada e fácil de rotear para agentes.

## Workflow

1. Verifique `CLAUDE.md` (ou `AGENTS.md` se o contexto for Codex) quanto ao impacto no roteamento.
2. Leia apenas os arquivos relevantes em `.agents/project/`.
3. Atualize skills quando a orientação for procedural.
4. Atualize checklists quando a orientação for uma revisão repetível.
5. Atualize `.agents/project/` quando a orientação for estado do projeto, roadmap ou princípio de arquitetura.
6. Roteie informações duradouras para `.agents` de acordo com a política de contexto.

## Referências Obrigatórias

- Leia `.claude/skills/project-governance/context-layout.md` ao alterar a estrutura do `.agents/` ou os pontos de entrada.
- Leia `.claude/skills/project-governance/entry-points.md` ao alterar `CLAUDE.md` ou `AGENTS.md`.
- Leia `.claude/skills/project-governance/governance-triggers.md` para decidir onde persistir conhecimento novo.
- Leia `.agents/project/context-policy.md` ao alterar a política de layout de contexto.
- Leia `.agents/project/architecture-principles.md` para decisões de arquitetura.
- Leia `.agents/project/decisions.md` para decisões aceitas do projeto.
- Leia `.agents/project/current-state.md` para o estado atual do projeto.
- Leia `.agents/project/roadmap.md` para mudanças de dívida técnica e roadmap.
