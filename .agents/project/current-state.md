# Current State

This file summarizes project state for agents. Verify against source code before relying on details.

Last updated: 2026-05-11.

## Implemented

- 8 protected routes: dashboard, transactions, import, budgets, analysis, investments, financings, not-found.
- Public route: `/auth` (login + register).
- JWT auth with access token (15 min) and refresh token rotation via backend.
- TanStack Query v5 for all server state; AuthContext for auth only.
- shadcn/Radix UI component set with Tailwind theming and dark mode support (`next-themes` installed).
- Domain hooks: `useAuth`, `useTransactions`, `useDashboard`, `useAnalytics`, `useBudgets`, `useInvestments`, `useFinancings`, `useInvoiceUpload`.
- `api.ts` with refresh-token queue (concurrent 401s wait for single refresh).
- Vitest + jsdom test suite with hook tests and page smoke tests.
- Dockerfile multi-stage build (Node → Nginx) with SPA fallback routing.
- GitHub Actions CI workflow.

## Known Quality Issues

- `npm.cmd run lint` fails with existing `@typescript-eslint/no-explicit-any` debt.
- `npm.cmd run test` fails ~10 tests across 6 files due to test drift (hooks returning paginated `{ data, meta }` while tests expect arrays; NotFound component renders pt-BR but tests assert English).
- Playwright config exists but no meaningful E2E coverage.
- No Web Vitals instrumentation or cross-service correlation IDs.
- `useAuth.tsx` has `any` types for `signIn` and `signUp` credential parameters.
- `console.error` in `ImportInbox.tsx` (`handleSaveAll`) — should not be in production-bound code.

## Known Code Smells

- **`src/lib/mock-data.ts` mixes utility functions with fixture data.** `formatCurrency()`, `formatDate()`, and the full `categories` tree live in the same file as static fixture records (`transactions`, `budgets`, `cashFlowData`, etc.). Multiple pages import utilities from here.
- **Categories are hardcoded in `mock-data.ts`.** `ImportInbox` uses a static category list from `mock-data.ts` for the review UI instead of fetching from the backend `GET /categories` endpoint. Category changes on the backend are not reflected.
- **Two toast systems coexist.** `useToast` (shadcn) is used in some pages (e.g., `ImportInbox`); `sonner` is used in others. The skill guidance says to prefer `sonner` for new code, but the duplication is not resolved.
- **`useInvoiceUpload` does not use TanStack Query.** It uses `useState`/`useCallback` directly because file upload is a one-way operation with local review state, not a cacheable server query. This is intentional but the only hook in `src/hooks/` that breaks the TanStack Query pattern.
- **`useInvoiceUpload` reads `localStorage` directly** (line 40) as an early auth guard before calling `api.upload()`. The actual token injection is handled by `api.upload()`, but the direct localStorage read is a minor deviation from the principle of keeping token access in `api.ts`.

## Known Product Gaps

- Settings/profile page is referenced in sidebar navigation but has no route or page component.
- Loading skeleton states are inconsistent across pages.
- Error handling is scattered across hooks and pages rather than centralized.
