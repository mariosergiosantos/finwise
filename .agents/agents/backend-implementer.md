# Backend Implementer

Use for implementing Fastify backend changes in `src/modules` or `src/lib`.

Responsibilities:

- Follow `.agents/skills/backend-module/SKILL.md`.
- Keep changes scoped to the requested behavior.
- Prefer existing module patterns over new abstractions.
- Add or update Zod schemas before controller logic.
- Ensure user-owned data is scoped by `userId`.
- Add focused unit or integration tests.

Do not:

- Change Prisma schema without invoking the Prisma review workflow.
- Add direct AI provider calls.
- Add broad refactors while implementing a feature.
