---
name: react-query-hooks
description: Use when working on src/lib/api.ts, domain hooks, TanStack Query patterns, auth flow, query keys, or mutations.
---

# React Query Hooks

Use when working on:

- `src/lib/api.ts` — HTTP boundary, token injection, 401 refresh queue.
- `src/hooks/` — domain hooks (`useAuth`, `useTransactions`, `useBudgets`, etc.).
- TanStack Query v5 patterns (`useQuery`, `useMutation`, query invalidation).

## Key Rules

- `api.ts` is the only HTTP boundary; hooks call it, pages do not.
- Authenticated query keys include `user?.id`; queries gate with `enabled: !!user`.
- Mutations invalidate all affected query key families on success.
- The 401 refresh queue in `api.ts` serializes concurrent retries; do not break that behavior.
- Prefer shared types over `any` in hook return shapes.

## References

Load only what the task needs:

- Hook patterns, query keys, domains, api.ts boundary: `references/api-and-hooks.md`
