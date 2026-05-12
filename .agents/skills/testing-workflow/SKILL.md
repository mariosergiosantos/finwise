---
name: testing-workflow
description: Use when writing, fixing, or reviewing Vitest tests — hook unit tests or page smoke tests.
---

# Testing Workflow

Use when working on:

- `src/test/hooks/` — hook unit tests.
- `src/test/pages/` — page smoke tests.
- `src/test/setup.ts` and `src/test/test-utils.tsx` — shared test setup.

## Key Rules

- Assert user-visible behavior in page smoke tests.
- For hooks: assert endpoint path, query gating (`enabled: !!user`), invalidation, and returned contract shape.
- Keep mocks aligned with backend response wrappers — paginated results are `{ data, meta }`, not plain arrays.
- Fix documented drift before adding new coverage.
- Do not duplicate setup already in `test-utils.tsx`.

## References

Load only what the task needs:

- Test stack, known failures, guidance: `references/testing.md`
