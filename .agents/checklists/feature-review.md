# Feature Review Checklist

Use when adding a new page, hook, or domain.

- New hook is in `src/hooks/`; query key includes `user?.id`; gated with `enabled: !!user`.
- Page imports only hooks, not `api.*`.
- Mutation invalidates related query key families on success.
- Route is registered in `src/App.tsx`; sidebar entry added in `AppSidebar.tsx` if user-visible.
- Smoke test added in `src/test/pages/`.
- Hook tests added in `src/test/hooks/`.
- New user-facing strings are in pt-BR.
- Loading state and error state handled.
- Backend API contract verified (endpoint exists, response shape confirmed).
