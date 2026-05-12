---
trigger: manual
---

# Context Maintenance

Use this rule only when the user explicitly asks to update project context or close a development session with local memory notes.

Update the smallest relevant file:

- `AGENTS.md` for repository-wide agent rules.
- `.agents/skills/finwise-frontend/references/*` for task-specific implementation guidance.
- `.context/*` only for historical progress or decision logs when explicitly requested.

Do not duplicate the same architecture fact in multiple files. Prefer a pointer to the owning file.
