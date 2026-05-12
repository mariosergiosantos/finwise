# UI And Routing

## Routes

`src/App.tsx` owns route registration and `ProtectedRoute`.

- `/auth`: public auth page.
- `/`: dashboard.
- `/transactions`: transactions.
- `/import`: invoice import inbox.
- `/analysis`: analytics page.
- `/budgets`: budgets.
- `/investments`: investments.
- `/financings`: financings.
- `*`: not found.

## Layout

- Protected pages render directly through `ProtectedRoute`; the page components use `AppLayout` where applicable.
- Navigation lives in `src/components/AppSidebar.tsx`.
- Keep route additions synchronized with sidebar navigation and smoke tests.

## UI Conventions

- Use primitives from `src/components/ui/`.
- Use `cn()` from `src/lib/utils.ts` for conditional classes.
- Currency and dates should use `formatCurrency()` and `formatDate()` from `src/lib/mock-data.ts`. Note: these live in mock-data.ts alongside fixture data — a known code smell tracked in `.agents/project/roadmap.md`.
- New date inputs should use `src/components/ui/date-input.tsx` when users type dates.
- Financial numeric inputs should accept Brazilian decimal commas when editing existing financial forms.
- Charts use Recharts; page-specific tooltip components currently live inline in page files.

## Page Size

Some pages are large. For risky changes, extract local helpers only when it reduces duplication or clarifies behavior. Do not perform broad page decomposition during unrelated feature work.
