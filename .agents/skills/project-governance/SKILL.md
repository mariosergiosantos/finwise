---
name: project-governance
description: Use when updating project memory, ADR/RFC decisions, roadmap, AGENTS.md, .agents structure, context migration, or architecture-governance documentation.
---

# Project Governance

Keep durable project memory concise, current, and easy for agents to route.

## Workflow

1. Check `AGENTS.md` for routing impact.
2. Read only the relevant files under `.agents/project/`.
3. Update skills when the guidance is procedural.
4. Update checklists when the guidance is a repeatable review.
5. Update `.agents/project/` when the guidance is project state, roadmap, or architecture principle.
6. Do not create a separate `.context/` archive; route durable information into `.agents`.

## Required References

- Read `.agents/project/context-policy.md` when changing context layout.
- Read `.agents/project/architecture-principles.md` for architecture decisions.
- Read `.agents/project/decisions.md` for accepted project decisions.
- Read `.agents/project/current-state.md` for current project state.
- Read `.agents/project/roadmap.md` for technical debt and roadmap changes.
