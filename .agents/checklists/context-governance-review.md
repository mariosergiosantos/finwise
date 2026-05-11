# Context Governance Review

Use when changing agent memory or documentation.

- Default context remains small.
- Procedural guidance lives in `.agents/skills`.
- Repeated review steps live in `.agents/checklists`.
- Durable project state lives in `.agents/project`.
- Historical details are either migrated into `.agents` or discarded as stale.
- `AGENTS.md` routes to context instead of duplicating it.
- Source code wins over stale docs when they conflict.
