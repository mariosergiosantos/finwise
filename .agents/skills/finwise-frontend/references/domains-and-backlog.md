# Domains And Backlog

Use this when the task touches product scope, route additions, sidebar changes, or feature planning.

## Implemented Domains

- Auth: login, register, logout, session restore through backend JWT endpoints.
- Dashboard: monthly totals, cash flow, net worth signals from investments and financings.
- Transactions: list, filters, create, update, delete, bulk import, summaries.
- Import inbox: upload PDF/CSV invoice, review parsed transactions, confirm bulk import, imported file history.
- Budgets: category/month/year budgets and spending analysis.
- Analysis: 50-30-20 rule, SaaS/subscription detection, budget variance, AI insights.
- Investments: CRUD, status/type/rate metadata, allocation charts by type and institution.
- Financings: CRUD, installment tracking, payment action, summary.

## Known Product Gaps

- Settings/profile page is referenced by navigation but needs a complete route/page before becoming product-ready.
- Profile editing needs a dedicated hook and backend contract if not already available.
- Consistent skeleton/loading states are still incomplete across pages.
- Error handling is still scattered across hooks/pages.
- README has historical setup details and should not be trusted for current frontend facts until refreshed.

## Future Feature Ideas

- Savings goals.
- Budget alerts/notifications.
- Report export as PDF/Excel.
- Multi-currency support.
- Offline/PWA mode.
- Shared household/family budget.
- Open Finance/Open Banking integration for Brazil.
- Dark mode toggle; `next-themes` is already installed.

## Agent Guidance

- Before adding a new domain, define hook shape, route, sidebar entry, tests, and API contract together.
- Do not use old Supabase/migration notes as frontend requirements; persistence is owned by the backend repository.
