# Frontend Implementer

Use for implementing new hooks, pages, or components in `src/hooks/`, `src/pages/`, or `src/components/`.

## Responsibilities

- Follow `.agents/skills/finwise-frontend/SKILL.md`.
- Keep changes scoped to the requested behavior.
- Prefer existing hook and page patterns over new abstractions.
- Pages must not call `api.*` directly.
- React Query keys must include `user?.id`; authenticated queries use `enabled: !!user`.
- Mutations must invalidate affected query key families.
- Add or update tests after changes.

## Do Not

- Call `api.*` from pages; route through a hook.
- Add Redux, Zustand, or other client state libraries.
- Perform broad page decomposition during unrelated feature work.
- Change auth token handling without a security review.
- Add new dependencies without confirming they are not already available in `package.json`.
