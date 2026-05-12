# AGENTS.md

Guidance for AI coding agents working in this repository.

## First Load

Use the local skill for FinWise-specific work:

```text
.agents/skills/finwise-frontend/SKILL.md
```

For context-sensitive work, run:

```powershell
.\scripts\agent-health.cmd
```

The `.context/` folder may contain historical notes. Prefer this file, current code, and the local skill references when they disagree.

## Commands

Use `npm.cmd` in PowerShell to avoid `npm.ps1` execution-policy failures.

```powershell
npm.cmd run dev        # Vite dev server, configured on port 8080
npm.cmd run build      # Production build
npm.cmd run lint       # ESLint
npm.cmd run test       # Vitest once
npm.cmd run test:watch # Vitest watch mode
```

## Architecture

FinWise Hub is a personal finance SPA built with React 18, TypeScript, Vite, Tailwind, shadcn/Radix, React Router, and TanStack Query.

The frontend talks to a local REST API through `src/lib/api.ts`. The API base URL is `VITE_API_URL`, falling back to `http://localhost:3333`.

## State

- Auth lives in `src/hooks/useAuth.tsx`.
- Access token key: `finwise-token`.
- Refresh token key: `finwise-refresh-token`.
- Failed token refresh dispatches `auth:logout`.
- Server state uses TanStack Query v5.
- Query keys include `user?.id` for authenticated data.
- Authenticated queries use `enabled: !!user`.
- Mutations invalidate affected query keys on success.

There is no Redux or Zustand.

## Data Flow

- `src/lib/api.ts` is the only frontend HTTP boundary.
- Feature hooks in `src/hooks/` call `api.*`.
- Pages import hooks and must not call `api.*` directly.
- File upload uses `api.upload()` and browser-managed `FormData` headers.

## Routing

Routes are registered in `src/App.tsx`.

- `/auth`: public auth page.
- `/`: dashboard.
- `/transactions`: transactions.
- `/import`: invoice import inbox.
- `/analysis`: analytics.
- `/budgets`: budgets.
- `/investments`: investments.
- `/financings`: financings.
- `*`: not found.

Protected routes render through `ProtectedRoute`.

## UI Conventions

- UI primitives live in `src/components/ui/`.
- Use `cn()` from `src/lib/utils.ts`.
- Use `formatCurrency()` and `formatDate()` from `src/lib/utils.ts`.
- Prefer `sonner` for new toast notifications.
- Charts use Recharts.
- New user-facing text should be pt-BR.

## Testing

Vitest uses jsdom with setup in `src/test/setup.ts`.

- Hook tests: `src/test/hooks/`.
- Page smoke tests: `src/test/pages/`.
- Shared wrapper: `src/test/test-utils.tsx`.

Known check status on 2026-05-11:

- `npm.cmd run lint` fails with existing lint debt, mostly `no-explicit-any`.
- `npm.cmd run test` fails with existing test drift in hooks/page smoke tests.

Update `.agents/skills/finwise-frontend/references/testing.md` when this status changes.

## Security

- Never commit real `.env` values, tokens, or credentials.
- `VITE_API_URL` is public frontend configuration, not a secret.
- Business authorization belongs to the backend API.
- Be careful when editing token storage, refresh flow, logout events, or upload handling.
