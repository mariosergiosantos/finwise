# AGENTS.md

Guidance for AI coding agents working in this repository.

Keep this file small. Load task-specific context from `.agents/skills/` only when needed.

## Project Snapshot

FinWise Hub is a personal finance SPA with React 18, TypeScript, Vite, Tailwind, shadcn/Radix, React Router, and TanStack Query. It consumes a Fastify REST backend at `VITE_API_URL` (default `http://localhost:3333`).

Core paths:

- `src/App.tsx` — providers, route declarations, `ProtectedRoute`.
- `src/lib/api.ts` — the only frontend HTTP boundary.
- `src/hooks/` — domain hooks (`useAuth`, `useTransactions`, `useBudgets`, etc.).
- `src/pages/` — route-level page components.
- `src/components/ui/` — shadcn/Radix primitives.

## Commands

Use `npm.cmd` in PowerShell to avoid execution-policy issues.

```powershell
npm.cmd run dev        # Vite dev server on :8080
npm.cmd run build      # Production build
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest once
npm.cmd run test:watch # Vitest watch mode
```

For context checks:

```powershell
.\scripts\agent-health.cmd
```

## Skill Routing

Before editing, choose the smallest relevant skill:

- `api.ts`, hooks, TanStack Query, query keys, auth flow, mutations:
  read `.agents/skills/react-query-hooks/SKILL.md`
- Pages, routes, layout, UI conventions, shadcn, Recharts:
  read `.agents/skills/page-development/SKILL.md`
- Vitest tests, hook tests, page smoke tests, test drift:
  read `.agents/skills/testing-workflow/SKILL.md`
- Auth flow, token handling, localStorage, file uploads, credentials:
  read `.agents/skills/security-review/SKILL.md`
- CI, Docker, Nginx, Vite config, npm scripts, build pipeline:
  read `.agents/skills/operations-quality/SKILL.md`

## Checklists

- Before code changes: `.agents/checklists/pre-implementation.md`
- Before finishing: `.agents/checklists/pre-commit.md`
- Adding a new feature or domain: `.agents/checklists/feature-review.md`
- Security-sensitive change: `.agents/checklists/security-review.md`
- Agent context update: `.agents/checklists/context-governance-review.md`

## Specialist Agent Profiles

- `.agents/agents/frontend-implementer.md`
- `.agents/agents/test-engineer.md`
- `.agents/agents/security-reviewer.md`
- `.agents/agents/ux-reviewer.md`
- `.agents/agents/architecture-governance-reviewer.md`

## Architecture Rules

- `src/lib/api.ts` is the only frontend HTTP boundary; pages must not call `api.*` directly.
- Pages import hooks; hooks call `api.*`.
- React Query keys include `user?.id` for all authenticated data.
- Authenticated queries use `enabled: !!user`.
- Mutations invalidate affected query key families on success.
- Auth state lives in `src/hooks/useAuth.tsx` (React context).
- Token keys: `finwise-token` (access), `finwise-refresh-token`.
- Failed refresh dispatches `auth:logout` and clears localStorage.
- No Redux or Zustand.
- New user-facing text in pt-BR.

## Security Rules

- Never commit real `.env` values, tokens, or credentials.
- `VITE_API_URL` is public config, not a secret.
- Business authorization belongs to the backend API.
- Do not set `Content-Type` manually for multipart uploads.

## Context Policy

Primary project memory lives in `.agents/project/`.

Procedural guidance belongs in `.agents/skills/`, repeatable reviews in `.agents/checklists/`, specialist prompts in `.agents/agents/`, and durable project state or decisions in `.agents/project/`.

Prefer source code over documentation when they conflict.
