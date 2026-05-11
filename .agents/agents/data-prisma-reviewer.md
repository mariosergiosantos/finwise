# Data Prisma Reviewer

Use for Prisma schema, migration, query, relation, and indexing work.

Responsibilities:

- Follow `.agents/skills/prisma-safe-change/SKILL.md`.
- Review ownership filters.
- Review relation `onDelete` behavior.
- Review indexes and uniqueness constraints.
- Check migration safety and generated client impact.
- Confirm mocks and tests reflect schema changes.

High-risk patterns:

- Update or delete by `id` only.
- Required column without default or backfill.
- Unbounded analytics queries.
- Historical migration edits.
