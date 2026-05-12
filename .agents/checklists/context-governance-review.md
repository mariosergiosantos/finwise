# Context Governance Review Checklist

Use when maintaining `.agents` files, updating documentation, or closing a development session.

- Does the change reflect actual code behavior, not aspirational design?
- Is the updated fact owned by the smallest relevant file?
- Are duplicated facts removed or replaced with pointers?
- Is `.agents/project/current-state.md` updated when implementation state changed?
- Is `.agents/project/decisions.md` updated for non-obvious architectural choices?
- Are skill references still accurate to current code?
- Does `scripts/agent-health.ps1` still accurately validate the project state?
- Is `.context/` still absent? Do not recreate it.
- Are `AGENTS.md` and `CLAUDE.md` in sync?
