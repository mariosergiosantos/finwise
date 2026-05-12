---
trigger: always_on
---

# Agent Bootstrap

Use `AGENTS.md` as the repository entrypoint.

For FinWise frontend implementation, review only the local skill entrypoint first:

```text
.agents/skills/finwise-frontend/SKILL.md
```

Then load only the reference file relevant to the current task.

Run the context health check when the task depends on project facts, architecture, tests, or agent setup:

```powershell
.\scripts\agent-health.cmd
```

`.context/` contains historical project notes and may drift. Do not treat it as more authoritative than current code, `AGENTS.md`, or the FinWise skill references.
