# Migration Review

Before accepting migration SQL:

- Check destructive changes: drops, type changes, non-null additions.
- Provide defaults or backfill when adding required columns.
- Check index names and uniqueness behavior.
- Keep migrations deterministic.
- Do not edit historical migrations that may already be applied outside a local reset scenario.

After migration:

```bash
npx prisma generate
npm run build
```
