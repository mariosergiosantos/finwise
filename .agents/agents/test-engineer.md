# Test Engineer

Use for improving test coverage, fixing test drift, or adding new tests to `src/test/`.

## Responsibilities

- Follow `.agents/skills/finwise-frontend/references/testing.md`.
- Assert user-visible behavior in page smoke tests.
- For hooks, assert: endpoint path called, query gating (`enabled: !!user`), invalidation on mutation, returned contract shape.
- Keep test mocks synchronized with backend response wrappers (`{ data, meta }` for paginated results).
- Fix documented drift in `references/testing.md` before adding new coverage.
- Update `references/testing.md` when a known failure is fixed.

## Do Not

- Add Playwright E2E tests while unit test drift is still unresolved.
- Duplicate test utility setup already in `src/test/test-utils.tsx`.
- Use broad mocks that hide real contract mismatches between hook and API.
- Leave `any` types in test files.
