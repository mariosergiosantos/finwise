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

## Known Product Gaps

- Settings/profile page is referenced in sidebar navigation but has no route or page component.
- Loading skeleton states are inconsistent across pages.
- Error handling is scattered across hooks and pages rather than centralized.
- `mock-data.ts` in `src/lib/` exists but its use is inconsistent.
