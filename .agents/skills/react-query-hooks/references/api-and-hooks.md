# API And Hooks

## Current Data Boundary

- `src/lib/api.ts` owns frontend HTTP calls.
- `VITE_API_URL` is the frontend API base URL; the code falls back to `http://localhost:3333`.
- Tokens live in `localStorage` as `finwise-token` and `finwise-refresh-token`.
- Refresh flow calls `POST /auth/refresh`; failed refresh removes both tokens and dispatches `auth:logout`.

## Hook Pattern

- Hooks live in `src/hooks/`.
- Pages consume hooks only; they must not call `api.get`, `api.post`, `api.put`, `api.delete`, or `api.upload` directly.
- Authenticated React Query calls include `user?.id` in the `queryKey` and use `enabled: !!user`.
- Mutations invalidate all affected domains. Example: transaction mutations invalidate `["transactions"]` and `["dashboard"]`.

## Domains

- `useAuth.tsx`: login, register, logout, restore current user with `/auth/me`.
- `useTransactions.ts`: transaction list, summary, imported files, bulk create.
- `useBudgets.ts`: budgets and budget spending.
- `useDashboard.ts`: dashboard stats and cash flow.
- `useAnalytics.ts`: analytics overview, financial rule, subscriptions, AI insights.
- `useInvestments.ts`: investments list, mutations, summary.
- `useFinancings.ts`: financings list, mutations, payment, summary.
- `useInvoiceUpload.ts`: invoice upload via multipart file.

## Exception: useInvoiceUpload

`useInvoiceUpload` does not use TanStack Query. It uses `useState`/`useCallback` directly because invoice upload is a one-way operation with local multi-step review state (upload → process → review → confirm), not a cacheable server query. This is the only hook in `src/hooks/` that intentionally breaks the TanStack Query pattern.

It also does a direct `localStorage.getItem('finwise-token')` read as an early auth guard before calling `api.upload()`. The token injection for the actual request is still handled by `api.upload()`.

## Implementation Guidance

- Add response/request types near the hook only for narrow changes; create shared contracts when multiple hooks/pages need the type.
- Avoid `catch(() => [])` for errors that the UI should surface. Keep fallback behavior only where it is an established product decision.
- Preserve the refresh-token queue behavior in `api.ts`; auth bugs affect every protected page.
