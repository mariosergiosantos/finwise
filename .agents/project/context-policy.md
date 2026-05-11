# Context Policy

Primary agent context lives in:

- `AGENTS.md`
- `.agents/skills/`
- `.agents/checklists/`
- `.agents/agents/`
- `.agents/project/`

The `.context/` directory is historical project memory. Do not load it by default.

Use `.context/` only when:

- investigating historical decisions not captured in `.agents/project`;
- comparing old project state to current source code;
- recovering information before deleting or rewriting historical docs.

When `.context/` and source code disagree, source code is operational truth. If the discrepancy matters, update `.agents/project` or the relevant skill.
