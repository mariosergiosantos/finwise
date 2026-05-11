# Context Policy

Primary agent context lives in:

- `AGENTS.md`
- `.agents/skills/`
- `.agents/checklists/`
- `.agents/agents/`
- `.agents/project/`

No separate `.context/` archive is maintained.

Store project knowledge by type:

- procedural guidance belongs in `.agents/skills/`;
- repeatable review steps belong in `.agents/checklists/`;
- specialist role prompts belong in `.agents/agents/`;
- durable project state, decisions, and roadmap belong in `.agents/project/`.

When documentation and source code disagree, source code is operational truth. If the discrepancy matters, update `.agents/project` or the relevant skill/checklist.
