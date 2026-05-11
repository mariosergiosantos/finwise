# Pre-Implementation Checklist

Use before changing code.

- Identify the target module, shared lib, or infrastructure boundary.
- Read one similar implementation before editing.
- Choose the relevant skill from `.agents/skills/`.
- Check whether the change touches auth, user-owned data, AI, Prisma, uploads, or env vars.
- Confirm the smallest useful test scope.
- Avoid unrelated refactors.
- Preserve existing uncommitted user changes.
