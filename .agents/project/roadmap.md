# Roadmap

Known gaps and future work. Not a commitment list.

## Near-Term (Quality Debt)

- Fix ESLint `no-explicit-any` debt across hooks and components (including `useAuth.tsx` credential params).
- Fix ~10 failing Vitest tests (test drift, not product bugs — see `current-state.md`).
- Add Playwright E2E coverage for the critical auth and transaction flows.
- Implement consistent skeleton loading states across pages.
- Centralize error handling (error boundary or shared error display pattern).
- Remove `console.error` from `ImportInbox.tsx`; surface errors through the existing toast/error state.
- Migrate `formatCurrency()` and `formatDate()` from `src/lib/mock-data.ts` to `src/lib/utils.ts`.
- Standardize on a single toast system: migrate pages using `useToast` (shadcn) to `sonner`.
- Add `useCategories` hook that fetches from backend `GET /categories` and replace the hardcoded `categories` list in `mock-data.ts` used by `ImportInbox`.

## Product Gaps

- Settings/profile page: route, page component, hook, and backend contract needed.
- Profile editing with avatar upload.
- Dark mode toggle UI (next-themes is installed; wiring to UI control pending).

## Future Features

- Savings goals with progress tracking.
- Budget alerts and push notifications.
- Report export (PDF, Excel/CSV).
- Multi-currency support.
- Offline/PWA mode with service worker.
- Shared household or family budgets.
- Open Finance / Open Banking integration for Brazil.

## Infrastructure

- Web Vitals instrumentation (CLS, LCP, FID) for performance monitoring.
- Cross-service correlation ID forwarded from backend to frontend errors.
- Frontend feature flags for gradual rollout of new features.
