# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev        # Dev server on port 8080
npm run build      # Production build
npm run lint       # ESLint
npm run test       # Run tests once (Vitest)
npm run test:watch # Tests in watch mode
```

## Architecture Overview

FinWise Hub is a personal finance management SPA (React 18 + TypeScript + Vite). It connects to a local REST API (`http://localhost:3333`) for data and Supabase for authentication.

### State management — two layers

1. **Auth** — `src/hooks/useAuth.tsx` exports `AuthProvider` and `useAuth()`. The token is stored in `localStorage` as `'finwise-token'` and restored via `GET /auth/me` on app load.
2. **Server state** — TanStack React Query (v5). All queries include `user?.id` in the query key and are gated with `enabled: !!user`. Mutations always invalidate the relevant query keys on success.

There is no Redux or Zustand.

### Data flow

`src/lib/api.ts` exports a thin fetch wrapper (`api.get`, `api.post`, `api.put`, `api.delete`, `api.upload`) that automatically injects the Bearer token from localStorage. Every feature hook calls this wrapper and wraps the result in `useQuery`/`useMutation`.

### Routing and layout

`src/App.tsx` defines all routes. Protected routes render through `<ProtectedRoute>`, which redirects unauthenticated users to `/auth`. Every protected page is wrapped in `<AppLayout>`, which provides the sidebar (`AppSidebar.tsx`) and responsive header.

### Hooks → Pages mapping

Each page sources data from one or more custom hooks in `src/hooks/`. Hook files are named after the domain entity (e.g., `useTransactions.ts`, `useBudgets.ts`). Pages import only hooks — they never call `api.*` directly.

### UI conventions

- Component primitives live in `src/components/ui/` (Shadcn/Radix).
- Use `cn()` from `src/lib/utils.ts` for conditional className merging.
- Toast notifications use `sonner` via the `toast` import (not the custom `use-toast.ts` hook, which is a legacy Shadcn wrapper).
- Currency: `formatCurrency()` in `src/lib/utils.ts`. Dates: `formatDate()` in the same file.
- Charts are built with Recharts; budget/category data uses custom `<CustomTooltip>` components defined inline in the page file.

### Environment variables

```
VITE_API_URL        # Backend base URL (default: http://localhost:3333)
```

### Path alias

`@/*` maps to `src/*` (configured in `tsconfig.app.json` and `vite.config.ts`).

### Testing

Vitest with jsdom. Setup file: `src/test/setup.ts`. Tests for hooks live in `src/test/hooks/`. Playwright config exists (`playwright.config.ts`) but E2E tests are minimal.
