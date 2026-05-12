# Pre-Commit Checklist

Use after code changes.

- Run `npm.cmd run lint` — note new issues; do not silently ignore them.
- Run `npm.cmd run test` — confirm tests pass, or document known drift in `references/testing.md`.
- Run `npm.cmd run build` when TypeScript contracts changed.
- Verify no tokens, credentials, or `.env` values were committed.
- Verify pages do not call `api.*` directly.
- Verify authenticated query keys include `user?.id`.
- Verify mutations invalidate affected query key families.
- Summarize changed files and test results.
