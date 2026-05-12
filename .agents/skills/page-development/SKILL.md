---
name: page-development
description: Use when adding or modifying pages, routes, layout components, or UI primitives.
---

# Page Development

Use when working on:

- `src/pages/` — route-level page components.
- `src/App.tsx` — route declarations and `ProtectedRoute`.
- `src/components/AppSidebar.tsx` — navigation.
- `src/components/ui/` — shadcn/Radix primitives.

## Key Rules

- Pages import only hooks; they must not call `api.*` directly.
- Register new routes in `App.tsx`; add sidebar entries in `AppSidebar.tsx`.
- Use `cn()` from `src/lib/utils.ts` for class merging.
- Use `formatCurrency()` and `formatDate()` from `src/lib/mock-data.ts` (not utils.ts — known debt, not yet migrated).
- New user-facing text in pt-BR.
- Before adding a new domain: define hook shape, route, sidebar entry, tests, and backend contract together.
- Do not decompose large pages during unrelated feature work.

## References

Load only what the task needs:

- Routes, layout, UI conventions, Recharts: `references/ui-and-routing.md`
