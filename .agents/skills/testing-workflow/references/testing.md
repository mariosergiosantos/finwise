# Testing

## Commands

Use these commands on Windows PowerShell:

```powershell
npm.cmd run lint
npm.cmd run test
npm.cmd run build
```

Plain `npm` can fail in this environment because PowerShell may block `npm.ps1`.

## Test Stack

- Vitest with jsdom.
- Setup file: `src/test/setup.ts`.
- Shared wrapper: `src/test/test-utils.tsx`.
- Hook tests live in `src/test/hooks/`.
- Page smoke tests live in `src/test/pages/`.

## Current Known Failures

As of 2026-05-11, local checks found:

- `npm.cmd run lint` fails with many `@typescript-eslint/no-explicit-any` errors, plus a few shadcn interface/require issues.
- `npm.cmd run test` runs only outside the sandbox here and fails 10 tests across 6 files.
- Common test drift: tests expecting array data while hooks now return paginated response objects.
- `NotFound` tests expect English text while the component renders Portuguese text.
- `Transactions` smoke tests need a `useTransactionsSummary` mock.

Update this reference after the checks become green.

## Testing Guidance

- Prefer asserting user-visible behavior in page tests.
- For hooks, assert endpoint paths, query gating, invalidation, and returned contract shape.
- Keep test mocks synchronized with backend response wrappers such as `{ data, meta }`.
