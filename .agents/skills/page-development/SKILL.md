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
- Use `cn()`, `formatCurrency()`, `formatDate()` from `src/lib/utils.ts`.
- New user-facing text in pt-BR.
- Before adding a new domain: define hook shape, route, sidebar entry, tests, and backend contract together.
- Do not decompose large pages during unrelated feature work.

## References

Load only what the task needs:

- Routes, layout, UI conventions, Recharts: `references/ui-and-routing.md`
