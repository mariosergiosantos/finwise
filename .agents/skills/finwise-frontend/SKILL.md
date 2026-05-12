---
name: finwise-frontend
description: Use when working inside the FinWise Hub frontend repository, especially for React/TypeScript/Vite changes, custom hooks, API integration, routing, tests, architecture review, or agent-context maintenance. This skill helps Codex load only the FinWise-specific guidance needed for the current task.
---

# FinWise Frontend

Use this skill to work on the FinWise Hub SPA without loading every project note into context.

## Start

1. Read `AGENTS.md` first.
2. Run `scripts/agent-health.cmd` when the task depends on project context, documentation accuracy, or agent setup.
3. Load only the reference file relevant to the task:
   - API/hooks/data fetching: `references/api-and-hooks.md`
   - UI/pages/layout: `references/ui-and-routing.md`
   - Product domains/backlog: `references/domains-and-backlog.md`
   - Engineering standards/deploy: `references/engineering-standards.md`
   - Tests and validation: `references/testing.md`
   - Security and agent context: `references/security-and-context.md`

## Working Rules

- Treat `src/lib/api.ts` as the only frontend HTTP boundary.
- Pages must import hooks, not call `api.*` directly.
- Keep React Query keys scoped with `user?.id` and gate authenticated queries with `enabled: !!user`.
- Mutations must invalidate affected query keys.
- Use `sonner` for new toast notifications unless editing existing legacy shadcn toast code.
- Prefer shared contracts/types over adding `any`.
- Do not update `.context/*` as a source of truth unless the user explicitly asks for memory/context maintenance.
- Treat `.context/README.md` as an archive notice, not implementation guidance.

## Commands

Use PowerShell-safe npm commands:

```powershell
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

Run the agent context check:

```powershell
.\scripts\agent-health.cmd
```
