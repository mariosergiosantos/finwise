---
name: backend-module
description: Use when creating or changing backend modules, Fastify routes, Zod schemas, controllers, services, or module tests in this repository. Applies to tasks under src/modules, shared route schemas, and endpoint behavior.
---

# Backend Module

Use the existing module shape before adding abstractions.

## Workflow

1. Inspect the target module and one similar mature module.
2. Update shared schemas before controller logic.
3. Keep routes declarative: hooks, Zod schemas, OpenAPI metadata, controller handler.
4. Keep controllers focused on HTTP concerns: parse input, get `userId`, call service or Prisma, shape response.
5. Move reusable or complex business logic into a service.
6. Scope user-owned data by `userId` in every read/update/delete.
7. Add or update focused Jest tests.
8. Run the narrowest useful test command, then `npm run build` for typed changes.

## Required References

- Read `references/module-pattern.md` when adding a new module or changing module structure.
- Read `references/route-schema-controller-service.md` when adding or changing endpoints.
- Read `references/test-pattern.md` when adding or updating tests.

## Local Rules

- Import Prisma from `src/lib/prisma`.
- Use Zod route schemas with `fastify-type-provider-zod`.
- Protected modules must register `verifyJWT` with `addHook('onRequest', verifyJWT)`.
- Prefer shared schemas from `src/lib/schemas.ts` for UUID params, pagination, and date ranges.
- Do not log secrets, tokens, passwords, file contents, or raw AI prompt payloads.
