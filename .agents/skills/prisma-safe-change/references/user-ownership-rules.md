# User Ownership Rules

For user-owned records:

- Read single: `findFirst({ where: { id, userId } })` or a compound unique if it exists.
- Update: first verify ownership, then update by safe unique identifier.
- Delete: first verify ownership, then delete.
- List: always include `userId` in `where`.

Avoid:

- `findUnique({ where: { id, userId } })` unless Prisma has a matching compound unique.
- `update({ where: { id } })` after trusting request params.
- `delete({ where: { id } })` without prior ownership validation.
