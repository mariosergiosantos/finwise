# Context Policy

Primary agent context lives in:

- `AGENTS.md` — concise entrypoint and router.
- `.agents/skills/` — procedural guidance per task type.
- `.agents/checklists/` — repeatable review steps.
- `.agents/agents/` — specialist role prompts.
- `.agents/project/` — durable project state, decisions, and roadmap.

## What Goes Where

- Procedural guidance (how to implement a hook, add a route): `.agents/skills/finwise-frontend/references/`.
- Repeatable review steps (pre-commit, security): `.agents/checklists/`.
- Specialist role framing (implementer, reviewer): `.agents/agents/`.
- Durable state (what is built, key decisions, known debt): `.agents/project/`.
  - `current-state.md` — implementation status changes.
  - `decisions.md` — non-obvious architectural decisions.
  - `roadmap.md` — new gaps or completed items.
  - `architecture-principles.md` — core design rules.
- Repository-wide routing and rules: `AGENTS.md`.

## Rules

- Do not duplicate facts across files. If a fact lives in code, point to the code.
- When documentation and source code disagree, source code is operational truth.
- Update the smallest file that owns the fact. Do not propagate changes to multiple files.
- `.context/` is removed. Do not recreate it.
- `AGENTS.md` and `CLAUDE.md` are equivalent; keep them in sync.

## Context Health

Run `.\scripts\agent-health.cmd` to validate project structure and detect stale assumptions.
