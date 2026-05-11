---
name: prisma-safe-change
description: Use when modifying prisma/schema.prisma, migrations, Prisma queries, data ownership rules, relations, indexes, or database-backed behavior.
---

# Prisma Safe Change

Database changes must preserve user ownership and migration safety.

## Workflow

1. Inspect `prisma/schema.prisma` and existing migrations for the target model.
2. Check ownership: user-owned models need `userId` and safe filters.
3. Check relation delete behavior.
4. Add indexes for common filters and joins.
5. Create a migration for schema changes.
6. Run `npx prisma generate` after schema changes.
7. Update tests and Prisma mocks.

## Required References

- Read `references/schema-change-checklist.md` for model or migration changes.
- Read `references/user-ownership-rules.md` for queries on user-owned data.
- Read `references/migration-review.md` before editing migration SQL.
