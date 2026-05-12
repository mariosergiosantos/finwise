# Architecture Principles

Use as concise architecture reference. Prefer source code when this file and implementation disagree.

## Core Decisions

- Runtime: browser SPA; build via Vite, serve via Nginx.
- Framework: React 18 with TypeScript strict mode.
- State: TanStack Query v5 for server state; no Redux or Zustand; `AuthContext` for auth only.
- UI: shadcn/Radix headless primitives in `src/components/ui/`; Tailwind for styling.
- Routing: React Router v6; routes declared in `src/App.tsx`.
- Validation: Zod for form input when needed; React Hook Form for form state.
- HTTP: single boundary at `src/lib/api.ts`; backend REST JSON at `VITE_API_URL`.
- Auth: JWT tokens in localStorage (`finwise-token`, `finwise-refresh-token`); backend owns all authorization.
- Language: pt-BR for all user-facing text.

## Data Flow Boundary

```
Pages → Hooks → api.ts → Backend REST API
```

Pages must not call `api.*` directly. Hooks must not be called from other hooks outside `useAuth`.

## Query Key Convention

All authenticated queries:
- include `user?.id` as the second key segment for data isolation.
- use `enabled: !!user` to prevent unauthenticated fetches.
- invalidate related query families on mutation success.

## Module Boundary

- `src/lib/api.ts` — HTTP, token injection, 401 retry queue, refresh flow.
- `src/hooks/` — domain data access and mutations via TanStack Query.
- `src/pages/` — route orchestration and rendering only.
- `src/components/ui/` — primitives; do not fork shadcn unless strictly necessary.
- `src/lib/utils.ts` — `cn()` only.
- `src/lib/mock-data.ts` — `formatCurrency()`, `formatDate()`, hardcoded `categories` tree, and static fixture data. Known code smell: utilities are co-located with dev fixtures and should eventually be migrated to `utils.ts`.

## Operational Rules

- Do not add client-side authorization logic; defer to backend API responses.
- Do not set `Content-Type` for multipart uploads; let browser manage it.
- Do not use `console.log` for debugging in production-bound code.
- Keep token handling isolated to `api.ts` and `useAuth.tsx`.

## Deviation Rule

If a change intentionally breaks these principles, document the reason in `.agents/project/decisions.md` before implementing broad structural changes.
